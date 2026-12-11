"""
Tests for osm_match.py: road-segment matching decisions and the name fallback order.
No network: Overpass answers are small fixtures, lookups are replaced with stubs.
Run:  cd backend && python -m pytest -q
"""

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import osm_match  # noqa: E402

LAT, LNG = 18.5000, 73.8000
M_LAT = 1 / 110_574.0     # degrees per metre (north-south)


def way(wid, name, lat_offset_m, highway="primary", **tags):
    """An east-west road passing lat_offset_m metres north of the test point."""
    lat = LAT + lat_offset_m * M_LAT
    t = {"highway": highway, **tags}
    if name:
        t["name"] = name
    return {"type": "way", "id": wid, "tags": t,
            "geometry": [{"lat": lat, "lon": LNG - 0.001}, {"lat": lat, "lon": LNG + 0.001}]}


def test_distance_to_way_is_point_to_segment():
    d = osm_match.distance_to_way_m(LAT, LNG, way(1, "A", 10)["geometry"])
    assert 9.5 < d < 10.5


def test_confirmed_nearest_named_road():
    r = osm_match.pick_road(LAT, LNG, [way(1, "Karve Road", 4), way(2, "Lane 5", 30, "residential")])
    assert r["status"] == "confirmed" and r["best"]["name"] == "Karve Road" and r["best"]["way_id"] == "1"


def test_ambiguous_when_two_roads_equally_close():
    r = osm_match.pick_road(LAT, LNG, [way(1, "Road A", 5), way(2, "Road B", -7)])
    assert r["status"] == "ambiguous" and r["runner_up"]["name"] == "Road B"


def test_same_road_split_in_two_ways_is_not_ambiguous():
    r = osm_match.pick_road(LAT, LNG, [way(1, "Road A", 5), way(2, "Road A", -6)])
    assert r["status"] == "confirmed"


def test_flyover_over_a_road_is_not_confirmed():
    r = osm_match.pick_road(LAT, LNG, [way(1, "X Flyover", 3, bridge="yes", layer="1"), way(2, "X Road", 14)])
    assert r["status"] == "ambiguous"


def test_too_far_and_nothing_found():
    assert osm_match.pick_road(LAT, LNG, [way(1, "Far Road", 35)])["status"] == "no_road_nearby"
    assert osm_match.pick_road(LAT, LNG, [])["status"] == "no_road_nearby"


def test_unnamed_road_and_footways_ignored():
    r = osm_match.pick_road(LAT, LNG, [way(1, None, 3, "residential"), way(2, "Footpath", 1, "footway")])
    assert r["status"] == "unnamed_road" and r["best"]["way_id"] == "1"


def test_service_road_does_not_beat_a_real_road_nearby():
    r = osm_match.pick_road(LAT, LNG, [way(1, "Parking aisle", 2, "service"), way(2, "Main Road", 6)])
    assert r["best"]["name"] == "Main Road"


def test_parse_address_components():
    a = osm_match.parse_address({"display_name": "Sant Jnaneshwar Marg, Moshi, Pimpri-Chinchwad, Pune District, Maharashtra, 412105, India",
                                 "address": {"road": "Sant Jnaneshwar Marg", "suburb": "Moshi", "city": "Pimpri-Chinchwad",
                                             "state_district": "Pune District", "state": "Maharashtra", "postcode": "412105"}})
    assert a == {"road": "Sant Jnaneshwar Marg", "locality": "Moshi", "city": "Pimpri-Chinchwad",
                 "district": "Pune District", "state": "Maharashtra", "postcode": "412105",
                 "full_address": "Sant Jnaneshwar Marg, Moshi, Pimpri-Chinchwad, Pune District, Maharashtra, 412105, India"}


def _stub(monkeypatch, match=None, addr=None, match_error=False):
    def fake_match(lat, lng):
        if match_error:
            raise osm_match.LookupUnavailable("offline")
        return osm_match.pick_road(lat, lng, match or [])
    monkeypatch.setattr(osm_match, "match_road", fake_match)
    monkeypatch.setattr(osm_match, "reverse_geocode", lambda lat, lng: addr)


ADDR = {"road": "Lookup Road", "locality": "Kothrud", "city": "Pune", "district": "Pune District",
        "state": "Maharashtra", "postcode": "411038", "full_address": "Lookup Road, Kothrud, Pune"}


def test_resolve_prefers_confirmed_osm(monkeypatch):
    _stub(monkeypatch, [way(9, "Karve Road", 3)], ADDR)
    r = osm_match.resolve_location(LAT, LNG, {"road": "Typed Road", "road_name_source": "user_entered"}, use_network=True)
    assert (r["road_name"], r["name_source"], r["osm_status"], r["osm_way_id"]) == ("Karve Road", "osm", "confirmed", "9")
    assert r["city"] == "Pune" and r["postcode"] == "411038"


def test_resolve_address_lookup_is_not_osm_confirmed(monkeypatch):
    _stub(monkeypatch, [way(1, "Road A", 5), way(2, "Road B", -7)], ADDR)
    r = osm_match.resolve_location(LAT, LNG, {}, use_network=True)
    assert r["name_source"] == "address_lookup" and r["osm_status"] == "ambiguous" and r["osm_way_id"] is None
    assert "not OSM-confirmed" in r["name_reason"]


def test_resolve_falls_back_to_app_name_then_unknown(monkeypatch):
    _stub(monkeypatch, match_error=True, addr=None)
    r = osm_match.resolve_location(LAT, LNG, {"road": "Stamp Rd", "road_name_source": "photo_stamp", "city": "Pune"},
                                   use_network=True)
    assert (r["road_name"], r["name_source"], r["osm_status"], r["city"]) == ("Stamp Rd", "photo_stamp", "unavailable", "Pune")
    r = osm_match.resolve_location(LAT, LNG, {}, use_network=True)
    assert r["road_name"] is None and r["name_source"] == "unknown" and r["name_reason"]


def test_resolve_offline_uses_place_text_first_part():
    r = osm_match.resolve_location(LAT, LNG, {"location": "6, Sinhgad Rd, Nanded Fata, Pune"}, use_network=False)
    assert r["road_name"] == "Sinhgad Rd" and r["name_source"] == "place_text" and r["osm_status"] == "disabled"


def test_new_app_place_text_is_not_used_as_road_name():
    # "Area, City" from a current app with no road found: "Moshi" is a locality, not a road
    r = osm_match.resolve_location(LAT, LNG, {"location": "Moshi, Pimpri-Chinchwad", "road": None, "city": "Pimpri-Chinchwad"},
                                   use_network=False)
    assert r["road_name"] is None and r["name_source"] == "unknown" and r["city"] == "Pimpri-Chinchwad"


def test_old_clients_and_demo_seed_keep_place_text_with_city():
    r = osm_match.resolve_location(LAT, LNG, {"location": "MG Road", "city": "Bengaluru"}, use_network=False)
    assert (r["road_name"], r["name_source"], r["city"]) == ("MG Road", "place_text", "Bengaluru")


def test_busy_server_falls_back_to_next_overpass_server(monkeypatch):
    calls = []

    def fake_http(url, data=None, service=""):
        calls.append(url)
        if len(calls) == 1:
            raise osm_match.LookupUnavailable("overpass-api.de: HTTP 502 Bad Gateway (server busy)")
        return {"elements": [way(7, "Backup Road", 3)]}
    monkeypatch.setattr(osm_match, "OVERPASS_URLS", ["https://a.example/api/interpreter", "https://b.example/api/interpreter"])
    monkeypatch.setattr(osm_match, "_http_json", fake_http)
    monkeypatch.setattr(osm_match, "_road_cache", osm_match._Cache())
    r = osm_match.match_road(LAT + 0.01, LNG)
    assert len(calls) == 2 and r["status"] in ("confirmed", "no_road_nearby")


def test_all_overpass_servers_down_reports_each_error(monkeypatch):
    def fake_http(url, data=None, service=""):
        raise osm_match.LookupUnavailable(f"{url}: HTTP 504")
    monkeypatch.setattr(osm_match, "OVERPASS_URLS", ["https://a.example/x", "https://b.example/x"])
    monkeypatch.setattr(osm_match, "_http_json", fake_http)
    monkeypatch.setattr(osm_match, "_road_cache", osm_match._Cache())
    try:
        osm_match.match_road(LAT + 0.02, LNG)
        assert False, "should raise"
    except osm_match.LookupUnavailable as exc:
        assert "a.example" in str(exc) and "b.example" in str(exc)


def test_address_lookup_failure_reason_is_recorded(monkeypatch):
    def broken(lat, lng):
        raise osm_match.LookupUnavailable("nominatim.openstreetmap.org: HTTP 403 Forbidden")
    monkeypatch.setattr(osm_match, "match_road", lambda lat, lng: osm_match.pick_road(lat, lng, []))
    monkeypatch.setattr(osm_match, "reverse_geocode", broken)
    r = osm_match.resolve_location(LAT, LNG, {"road": None}, use_network=True)
    assert r["name_source"] == "unknown" and "HTTP 403" in r["name_reason"]
