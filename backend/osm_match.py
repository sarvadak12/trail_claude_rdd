"""
RoadWatch location resolver: which road is this photo on, and what is its address?

Two separate OpenStreetMap services are used, and their results are kept apart:

  1. Road-segment matching (Overpass API)
     Finds the OSM road ways within SEARCH_RADIUS_M of the photo's coordinates and measures the
     distance from the point to each way's actual geometry (point-to-segment, in metres).
     A road is only "confirmed" when:
       - the nearest suitable road is within MATCH_MAX_M, and
       - no other road with a different name is almost as close (AMBIGUITY_MARGIN_M; wider when
         one of the two is a bridge or flyover, because stacked roads overlap on the map).
     Only a confirmed match may set name_source = "osm".

  2. Reverse geocoding (Nominatim)
     Returns the address around the point: road, locality, city, district, state, postcode and
     the full display address. A road name from here is an *address lookup*, never an OSM
     road-segment confirmation, even though Nominatim also uses OSM data.

Road-name priority (the source of every name is recorded):
    osm (confirmed segment) -> address_lookup (server Nominatim) -> name the app sent
    (photo_stamp / address_lookup / user_entered / place_text) -> unknown

Nothing here invents a result: when a service fails or finds nothing, the reason is recorded and
the next source is used. Only the Python standard library is used.

Configuration (environment variables, all optional):
    ROADWATCH_OSM=0                    turn off all network lookups (tests, offline installs)
    ROADWATCH_OSM_USER_AGENT           identify your install to OSM, e.g. "RoadWatch/1.0 (you@example.com)"
    ROADWATCH_OVERPASS_URL             comma-separated list, tried in order
                                       (default overpass-api.de, then overpass.osm.jp)
    ROADWATCH_NOMINATIM_URL            default https://nominatim.openstreetmap.org/reverse
    ROADWATCH_OSM_TIMEOUT              seconds per request, default 8
    ROADWATCH_OSM_MATCH_M              max distance to accept a road, default 25
    ROADWATCH_OSM_SEARCH_M             search radius, default 40

Command line (inside backend/), useful for checking a single point:
    python osm_match.py 18.55298 73.88972
"""

from __future__ import annotations

import json
import re
import math
import os
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import OrderedDict


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.getenv(name, default))
    except (TypeError, ValueError):
        return default


# Public Overpass servers are often overloaded (HTTP 502/504/429). Several can be listed, comma-separated;
# they are tried in order. The second default is a public test server and may be down at times.
OVERPASS_URLS = [u.strip() for u in os.getenv(
    "ROADWATCH_OVERPASS_URL",
    "https://overpass-api.de/api/interpreter,https://overpass.osm.jp/api/interpreter").split(",") if u.strip()]
OVERPASS_URL = OVERPASS_URLS[0] if OVERPASS_URLS else ""
NOMINATIM_URL = os.getenv("ROADWATCH_NOMINATIM_URL", "https://nominatim.openstreetmap.org/reverse")
USER_AGENT = os.getenv("ROADWATCH_OSM_USER_AGENT", "RoadWatch/1.0 (+https://github.com/sarvadak12/trail_rdd)")
TIMEOUT_S = _env_float("ROADWATCH_OSM_TIMEOUT", 8.0)
SEARCH_RADIUS_M = _env_float("ROADWATCH_OSM_SEARCH_M", 40.0)
MATCH_MAX_M = _env_float("ROADWATCH_OSM_MATCH_M", 25.0)
AMBIGUITY_MARGIN_M = 6.0           # a different road this much further away still makes the match unsure
BRIDGE_MARGIN_M = 15.0             # flyover above a road: the two overlap on the map
SERVICE_PENALTY_M = 8.0            # driveways / parking aisles only win when nothing else is close
FAILURE_COOLDOWN_S = 60.0          # after a network failure, skip that server for a minute
BUSY_COOLDOWN_S = 20.0             # after "server busy" (HTTP 429/502/503/504), a shorter pause
BUSY_RETRY_WAIT_S = 2.0            # one quick retry on the same server when it says it is busy
NOMINATIM_SPACING_S = 1.1          # Nominatim usage policy: at most 1 request per second

# Roads a vehicle-surface photo can be on. Footways, paths, steps, tracks etc. are left out.
ROAD_TYPES = (
    "motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential",
    "living_street", "service", "road", "busway",
    "motorway_link", "trunk_link", "primary_link", "secondary_link", "tertiary_link",
)

# Labels shared with the frontend (Admin -> Locations).
NAME_SOURCES = {
    "osm": "OpenStreetMap road match",
    "address_lookup": "Address lookup",
    "photo_stamp": "Text printed on the photo",
    "user_entered": "Entered by the reporter",
    "place_text": "Place name sent with the report",
    "admin": "Renamed by an admin",
    "unknown": "No road name found",
}
OSM_STATUSES = ("confirmed", "ambiguous", "unnamed_road", "no_road_nearby", "unavailable", "disabled")
CLIENT_NAME_SOURCES = ("photo_stamp", "address_lookup", "user_entered")
_ROADISH = re.compile(
    r"\b(rd|road|marg|path|street|st|lane|ln|highway|hwy|nh|sh|bypass|expressway|chowk|flyover|bridge|avenue)\b", re.I)


def enabled() -> bool:
    return os.getenv("ROADWATCH_OSM", "1").strip().lower() not in ("0", "false", "no", "off")


# ── small cache + failure cool-down ─────────────────────────────────────────

class _Cache:
    def __init__(self, size: int = 512, ttl_s: float = 24 * 3600):
        self.size, self.ttl = size, ttl_s
        self.data: OrderedDict = OrderedDict()
        self.lock = threading.Lock()

    def get(self, key):
        with self.lock:
            hit = self.data.get(key)
            if not hit or time.time() - hit[0] > self.ttl:
                return None
            self.data.move_to_end(key)
            return hit[1]

    def put(self, key, value):
        with self.lock:
            self.data[key] = (time.time(), value)
            self.data.move_to_end(key)
            while len(self.data) > self.size:
                self.data.popitem(last=False)


_road_cache = _Cache()
_addr_cache = _Cache()
_down_until: dict[str, float] = {}     # per server URL
_nominatim_lock = threading.Lock()
_nominatim_last = [0.0]


class LookupUnavailable(Exception):
    """The service could not be reached or answered with an error."""


def _key(lat: float, lng: float) -> tuple:
    return (round(lat, 5), round(lng, 5))       # ~1 m


def _http_json(url: str, data: bytes | None = None, service: str = "") -> object:
    """GET (or POST when data is given) and parse JSON. One quick retry when the server says it is busy."""
    host = urllib.parse.urlsplit(url).netloc
    if time.time() < _down_until.get(host, 0):
        raise LookupUnavailable(f"{host} skipped after a recent failure")
    for attempt in (1, 2):
        req = urllib.request.Request(url, data=data, headers={
            "User-Agent": USER_AGENT, "Accept": "application/json", "Accept-Language": "en"})
        try:
            with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            busy = exc.code in (429, 502, 503, 504)
            if busy and attempt == 1:
                time.sleep(BUSY_RETRY_WAIT_S)
                continue
            _down_until[host] = time.time() + (BUSY_COOLDOWN_S if busy else FAILURE_COOLDOWN_S)
            raise LookupUnavailable(f"{host}: HTTP {exc.code} {exc.reason}"
                                    + (" (server busy)" if busy else "")) from exc
        except (urllib.error.URLError, TimeoutError, OSError, ValueError) as exc:
            _down_until[host] = time.time() + FAILURE_COOLDOWN_S
            reason = getattr(exc, "reason", exc)
            raise LookupUnavailable(f"{host}: {reason}") from exc
    raise LookupUnavailable(f"{host}: no answer")


# ── geometry ────────────────────────────────────────────────────────────────

def _to_xy(lat: float, lng: float, lat0: float, lng0: float) -> tuple[float, float]:
    """Local flat projection in metres around (lat0, lng0); accurate to well under 1 m at 50 m."""
    return ((lng - lng0) * 111_320.0 * math.cos(math.radians(lat0)), (lat - lat0) * 110_574.0)


def distance_to_way_m(lat: float, lng: float, geometry: list[dict]) -> float | None:
    """Shortest distance (m) from the point to a way's polyline ([{lat, lon}, ...])."""
    pts = [_to_xy(p["lat"], p["lon"], lat, lng) for p in geometry or [] if "lat" in p and "lon" in p]
    if not pts:
        return None
    if len(pts) == 1:
        return math.hypot(*pts[0])
    best = None
    for (x1, y1), (x2, y2) in zip(pts, pts[1:]):
        dx, dy = x2 - x1, y2 - y1
        seg = dx * dx + dy * dy
        t = 0.0 if seg == 0 else max(0.0, min(1.0, -(x1 * dx + y1 * dy) / seg))
        d = math.hypot(x1 + t * dx, y1 + t * dy)
        best = d if best is None or d < best else best
    return best


def _name_of(tags: dict) -> str | None:
    for k in ("name:en", "name", "official_name", "ref"):
        v = (tags.get(k) or "").strip()
        if v:
            return v
    return None


def _same_name(a: str | None, b: str | None) -> bool:
    norm = lambda s: " ".join("".join(ch if ch.isalnum() else " " for ch in (s or "").lower()).split())
    return bool(a) and norm(a) == norm(b)


def _is_bridge(tags: dict) -> bool:
    try:
        layer = int(str(tags.get("layer", "0")).split(";")[0])
    except ValueError:
        layer = 0
    return tags.get("bridge") not in (None, "no") or layer > 0


def pick_road(lat: float, lng: float, elements: list[dict]) -> dict:
    """
    Pure decision step (tested without network). elements = Overpass 'way' elements with tags and geometry.
    Returns {status, reason, best, runner_up, candidates}.
    """
    cands = []
    for el in elements or []:
        if el.get("type") != "way":
            continue
        tags = el.get("tags") or {}
        hw = tags.get("highway")
        if hw not in ROAD_TYPES or tags.get("area") == "yes":
            continue
        d = distance_to_way_m(lat, lng, el.get("geometry") or [])
        if d is None:
            continue
        cands.append({
            "way_id": str(el.get("id")), "name": _name_of(tags), "highway": hw,
            "distance_m": round(d, 1), "bridge": _is_bridge(tags),
            "rank": d + (SERVICE_PENALTY_M if hw == "service" else 0.0),
        })
    cands.sort(key=lambda c: c["rank"])
    out = {"best": cands[0] if cands else None, "runner_up": None,
           "candidates": [{k: v for k, v in c.items() if k != "rank"} for c in cands[:5]]}
    if not cands:
        return {**out, "status": "no_road_nearby",
                "reason": f"No OpenStreetMap road within {SEARCH_RADIUS_M:.0f} m of the coordinates."}
    best = cands[0]
    if best["distance_m"] > MATCH_MAX_M:
        return {**out, "status": "no_road_nearby",
                "reason": f"Nearest OpenStreetMap road is {best['distance_m']:.0f} m away (limit {MATCH_MAX_M:.0f} m)."}
    # Another road with a different identity almost as close -> do not guess.
    for other in cands[1:]:
        if _same_name(best["name"], other["name"]):
            continue
        margin = BRIDGE_MARGIN_M if best["bridge"] != other["bridge"] else AMBIGUITY_MARGIN_M
        if other["rank"] - best["rank"] <= margin and other["distance_m"] <= MATCH_MAX_M:
            out["runner_up"] = other
            names = " / ".join(n or "an unnamed road" for n in (best["name"], other["name"]))
            return {**out, "status": "ambiguous",
                    "reason": f"Two OpenStreetMap roads are about equally close ({names}); not confirmed."}
    if not best["name"]:
        return {**out, "status": "unnamed_road",
                "reason": f"Nearest OpenStreetMap road ({best['highway']}, {best['distance_m']:.0f} m) has no name."}
    return {**out, "status": "confirmed",
            "reason": f"Matched OpenStreetMap way {best['way_id']} ({best['highway']}) {best['distance_m']:.0f} m away."}


# ── network lookups ─────────────────────────────────────────────────────────

def match_road(lat: float, lng: float) -> dict:
    """Overpass road-segment match. Raises LookupUnavailable on network/API failure."""
    key = _key(lat, lng)
    cached = _road_cache.get(key)
    if cached is not None:
        return cached
    types = "|".join(ROAD_TYPES)
    query = (f'[out:json][timeout:{int(TIMEOUT_S)}];'
             f'way(around:{SEARCH_RADIUS_M:.0f},{lat:.7f},{lng:.7f})[highway~"^({types})$"];'
             f'out tags geom;')
    errors, data = [], None
    for url in OVERPASS_URLS:
        try:
            data = _http_json(url, urllib.parse.urlencode({"data": query}).encode(), "overpass")
        except LookupUnavailable as exc:
            errors.append(str(exc))
            continue
        if isinstance(data, dict) and "elements" in data and not data.get("remark", "").startswith("runtime error"):
            break
        errors.append(f"{urllib.parse.urlsplit(url).netloc}: unexpected answer")
        data = None
    if data is None:
        raise LookupUnavailable("; ".join(errors) or "no Overpass server configured")
    result = pick_road(lat, lng, data["elements"])
    _road_cache.put(key, result)
    return result


def parse_address(nominatim: dict) -> dict:
    a = (nominatim or {}).get("address") or {}
    pick = lambda *keys: next((a[k].strip() for k in keys if isinstance(a.get(k), str) and a[k].strip()), None)
    return {
        "road": pick("road", "pedestrian", "highway", "residential", "living_street"),
        "locality": pick("neighbourhood", "suburb", "quarter", "city_district", "hamlet", "village"),
        "city": pick("city", "town", "municipality", "village", "county"),
        "district": pick("state_district", "county", "district"),
        "state": pick("state"),
        "postcode": pick("postcode"),
        "full_address": (nominatim or {}).get("display_name") or None,
    }


def reverse_geocode(lat: float, lng: float) -> dict | None:
    """Nominatim reverse geocoding (address only). Raises LookupUnavailable on failure."""
    key = _key(lat, lng)
    cached = _addr_cache.get(key)
    if cached is not None:
        return cached or None
    with _nominatim_lock:
        wait = NOMINATIM_SPACING_S - (time.time() - _nominatim_last[0])
        if wait > 0:
            time.sleep(wait)
        try:
            data = _http_json(f"{NOMINATIM_URL}?" + urllib.parse.urlencode(
                {"lat": f"{lat:.7f}", "lon": f"{lng:.7f}", "format": "jsonv2", "zoom": 18, "addressdetails": 1}),
                service="nominatim")
        finally:
            _nominatim_last[0] = time.time()
    if not isinstance(data, dict) or data.get("error"):
        _addr_cache.put(key, {})
        return None
    result = parse_address(data)
    _addr_cache.put(key, result)
    return result


# ── combining everything ────────────────────────────────────────────────────

def _clean(v, limit: int = 300) -> str | None:
    return v.strip()[:limit] if isinstance(v, str) and v.strip() else None


def _hint_road(hints: dict) -> tuple[str | None, str]:
    """Road name the app sent and where it came from. Old clients only send 'location' (place text)."""
    road = _clean(hints.get("road"), 120)
    src = hints.get("road_name_source")
    if road:
        return road, src if src in CLIENT_NAME_SOURCES else "place_text"
    # Current app versions send the road separately; their place text is "Area, City" and its first
    # part may be a locality, so it is not used as a road name. Older clients only send the place text.
    # (Current apps always include the "road" field, even when empty.)
    if "road" in hints:
        return None, "unknown"
    place = _clean(hints.get("location"), 300)
    if not place:
        return None, "unknown"
    parts = [p.strip() for p in place.split(",") if p.strip() and not p.strip().replace("/", "").isdigit()]
    roadish = next((p for p in parts if _ROADISH.search(p)), None)
    return ((roadish or (parts[0] if parts else ""))[:120] or None), "place_text"


def _empty(osm_status: str, reason: str) -> dict:
    return {"road_name": None, "name_source": "unknown", "name_reason": None, "osm_status": osm_status,
            "osm_reason": reason, "osm_way_id": None, "osm_highway": None, "osm_distance_m": None,
            "locality": None, "city": None, "district": None, "state": None, "postcode": None,
            "full_address": None}


def resolve_location(lat: float, lng: float, hints: dict | None = None, use_network: bool | None = None) -> dict:
    """
    Never raises. hints = fields the app sent (road, road_name_source, locality, city, district,
    state, postcode, full_address, location). The returned dict is what the database stores.
    """
    hints = hints or {}
    net = enabled() if use_network is None else use_network
    reason = ("OpenStreetMap lookups are turned off on this server (ROADWATCH_OSM=0)." if not enabled()
              else "No OpenStreetMap check was run for this report.")
    out = _empty("disabled" if not net else "unavailable", reason if not net else "")
    match, addr, addr_error = None, None, None
    if net:
        try:
            match = match_road(lat, lng)
            out["osm_status"], out["osm_reason"] = match["status"], match["reason"]
            if match["best"] and match["status"] in ("confirmed", "unnamed_road"):
                out["osm_way_id"] = match["best"]["way_id"]
                out["osm_highway"] = match["best"]["highway"]
                out["osm_distance_m"] = match["best"]["distance_m"]
        except LookupUnavailable as exc:
            out["osm_status"] = "unavailable"
            out["osm_reason"] = f"OpenStreetMap road matching unavailable ({exc}). Use Re-check OSM to try again."
        except Exception as exc:  # never block a report because of a lookup bug
            out["osm_status"], out["osm_reason"] = "unavailable", f"OpenStreetMap road matching failed ({exc})."
        try:
            addr = reverse_geocode(lat, lng)
            if addr is None:
                addr_error = "address lookup found nothing at these coordinates"
        except Exception as exc:
            addr, addr_error = None, f"address lookup unavailable ({exc})"

    # Address: server lookup first, then what the app read (photo stamp / its own lookup).
    for k in ("locality", "city", "district", "state", "postcode", "full_address"):
        out[k] = _clean((addr or {}).get(k)) or _clean(hints.get(k))

    hint_road, hint_src = _hint_road(hints)
    if match and match["status"] == "confirmed":
        out["road_name"], out["name_source"] = match["best"]["name"], "osm"
        out["name_reason"] = match["reason"]
    elif addr and addr.get("road"):
        out["road_name"], out["name_source"] = addr["road"], "address_lookup"
        out["name_reason"] = f"{out['osm_reason'] or 'No OpenStreetMap match.'} Name from address lookup (not OSM-confirmed)."
    elif hint_road:
        out["road_name"], out["name_source"] = hint_road, hint_src
        out["name_reason"] = f"{out['osm_reason'] or 'No OpenStreetMap match.'} Name sent by the app ({NAME_SOURCES[hint_src].lower()})."
    else:
        tail = f"No road name: {addr_error}." if addr_error else "No road name from address lookup either."
        out["name_reason"] = f"{out['osm_reason'] or 'No OpenStreetMap match.'} {tail}"
    if addr_error and out["name_source"] != "unknown":
        out["name_reason"] = f"{out['name_reason']} ({addr_error[0].upper()}{addr_error[1:]}.)"
    return out


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    la, ln = float(sys.argv[1]), float(sys.argv[2])
    try:
        m = match_road(la, ln)
    except LookupUnavailable as e:
        m = {"status": "unavailable", "reason": str(e)}
    print("Road match:", json.dumps(m, indent=2, ensure_ascii=False))
    try:
        print("Address:", json.dumps(reverse_geocode(la, ln), indent=2, ensure_ascii=False))
    except LookupUnavailable as e:
        print("Address: unavailable", e)
    print("Resolved:", json.dumps(resolve_location(la, ln, use_network=True), indent=2, ensure_ascii=False))
