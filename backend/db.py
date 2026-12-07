"""
RoadWatch storage layer — SQLite (one file: backend/roadwatch.db).

Replaces Supabase. Holds:
  users              accounts (email + salted PBKDF2 password hash, role user/admin)
  road_areas         road patches: every report within GROUP_RADIUS_M of a patch centre
  road_reports       one row per analysed / reported photo
  damage_detections  one row per detected defect
  quality_history    score timeline per road patch
  notifications      per-user messages (optional)

Geolocation: each report stores latitude/longitude. A new report joins the nearest
patch whose centre is within 75 m (great-circle / haversine distance), otherwise a
new patch is created at that point. Images are files on disk (backend/uploads/);
the database stores their URL path.

Only the Python standard library is used. Command line (run inside backend/):
    python db.py make-admin you@example.com
    python db.py make-user you@example.com
    python db.py reset-password you@example.com NewPassword123
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import math
import os
import secrets
import sqlite3
import sys
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone

from scoring import canonical, score_to_category

HERE = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.getenv("ROADWATCH_DB", os.path.join(HERE, "roadwatch.db"))
GROUP_RADIUS_M = 50.0              # a segment is ~100 m of one road (50 m either side of its centre)
TOKEN_TTL_S = 7 * 24 * 3600        # stay signed in for a week
TREND_THRESHOLD = 5.0              # score change treated as noise

_lock = threading.Lock()

SCHEMA = """
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name     TEXT,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  avatar_url    TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS road_areas (
  id                     TEXT PRIMARY KEY,
  road_name              TEXT NOT NULL DEFAULT 'Unknown Road',
  city                   TEXT DEFAULT 'Unknown City',
  centre_lat             REAL NOT NULL,
  centre_lng             REAL NOT NULL,
  grouping_radius_meters REAL NOT NULL DEFAULT 75.0,
  current_quality_score  REAL DEFAULT 100.0,
  previous_quality_score REAL DEFAULT 100.0,
  condition_label        TEXT DEFAULT 'Good',
  trend_status           TEXT DEFAULT 'Insufficient data',
  first_observed_date    TEXT,
  latest_observed_date   TEXT,
  report_count           INTEGER NOT NULL DEFAULT 0,
  contributor_count      INTEGER NOT NULL DEFAULT 0,
  is_public              INTEGER NOT NULL DEFAULT 1,
  created_at             TEXT NOT NULL,
  updated_at             TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS road_areas_lat_idx ON road_areas (centre_lat, centre_lng);

CREATE TABLE IF NOT EXISTS road_reports (
  id                       TEXT PRIMARY KEY,
  user_id                  TEXT REFERENCES users(id) ON DELETE SET NULL,
  road_area_id             TEXT REFERENCES road_areas(id) ON DELETE SET NULL,
  image_url                TEXT,
  annotated_image_url      TEXT,
  image_hash               TEXT,
  latitude                 REAL,
  longitude                REAL,
  location_source          TEXT,
  location_accuracy_meters REAL,
  authenticity_status      TEXT,
  road_quality_score       REAL,
  quality_category         TEXT,
  processing_status        TEXT NOT NULL DEFAULT 'completed',
  status                   TEXT NOT NULL DEFAULT 'open',
  model_version            TEXT,
  scoring_version          TEXT,
  is_public                INTEGER NOT NULL DEFAULT 0,
  name                     TEXT,
  email                    TEXT,
  location                 TEXT,
  damage_type              TEXT,
  description              TEXT,
  confidence               REAL,
  detections               TEXT NOT NULL DEFAULT '[]',
  capture_time             TEXT,
  created_at               TEXT NOT NULL,
  updated_at               TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS road_reports_created_idx ON road_reports (created_at);
CREATE INDEX IF NOT EXISTS road_reports_area_idx    ON road_reports (road_area_id);
CREATE INDEX IF NOT EXISTS road_reports_user_idx    ON road_reports (user_id);

CREATE TABLE IF NOT EXISTS damage_detections (
  id                  TEXT PRIMARY KEY,
  report_id           TEXT NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
  damage_type         TEXT NOT NULL,
  raw_class           TEXT,
  confidence          REAL NOT NULL,
  severity            TEXT NOT NULL,
  affected_area_ratio REAL DEFAULT 0.0,
  bbox                TEXT NOT NULL DEFAULT '[0,0,0,0]',
  created_at          TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS damage_detections_report_idx ON damage_detections (report_id);

CREATE TABLE IF NOT EXISTS quality_history (
  id               TEXT PRIMARY KEY,
  road_area_id     TEXT NOT NULL REFERENCES road_areas(id) ON DELETE CASCADE,
  report_id        TEXT NOT NULL UNIQUE REFERENCES road_reports(id) ON DELETE CASCADE,
  quality_score    REAL NOT NULL,
  quality_category TEXT NOT NULL,
  condition_label  TEXT NOT NULL,
  map_color        TEXT NOT NULL,
  report_date      TEXT NOT NULL,
  damage_summary   TEXT,
  created_at       TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS quality_history_area_idx ON quality_history (road_area_id, report_date);

CREATE TABLE IF NOT EXISTS report_votes (
  report_id  TEXT NOT NULL REFERENCES road_reports(id) ON DELETE CASCADE,
  voter      TEXT NOT NULL,           -- "u:<user id>" when signed in, otherwise "d:<device id>"
  value      INTEGER NOT NULL,        -- 1 = confirm, -1 = dispute
  created_at TEXT NOT NULL,
  PRIMARY KEY (report_id, voter)
);
CREATE INDEX IF NOT EXISTS report_votes_report_idx ON report_votes (report_id);

CREATE TABLE IF NOT EXISTS notifications (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title      TEXT,
  message    TEXT,
  type       TEXT,
  link       TEXT,
  is_read    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
"""


class DBError(Exception):
    """Raised with a user-facing message and an HTTP status."""

    def __init__(self, message: str, status: int = 400):
        super().__init__(message)
        self.status = status


# ── connection ──────────────────────────────────────────────────────────────

def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds")


def new_id() -> str:
    return str(uuid.uuid4())


@contextmanager
def connect():
    """One connection per operation; writes are serialised by a lock."""
    with _lock:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            conn.close()


def init_db() -> None:
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    with connect() as conn:
        conn.executescript(SCHEMA)


# ── passwords & tokens ─────────────────────────────────────────────────────

_PBKDF2_ITER = 200_000


def hash_password(password: str) -> str:
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, _PBKDF2_ITER)
    return f"pbkdf2_sha256${_PBKDF2_ITER}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iters, salt_hex, digest_hex = stored.split("$")
        digest = hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt_hex), int(iters))
        return hmac.compare_digest(digest.hex(), digest_hex)
    except Exception:
        return False


def _secret() -> bytes:
    env = os.getenv("ROADWATCH_SECRET")
    if env:
        return env.encode()
    path = os.path.join(HERE, ".roadwatch_secret")
    if not os.path.exists(path):
        with open(path, "w") as f:
            f.write(secrets.token_hex(32))
    with open(path) as f:
        return f.read().strip().encode()


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _unb64(text: str) -> bytes:
    return base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))


def make_token(user_id: str) -> str:
    body = _b64(json.dumps({"uid": user_id, "exp": int(time.time()) + TOKEN_TTL_S}).encode())
    sig = _b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())
    return f"{body}.{sig}"


def read_token(token: str | None) -> str | None:
    if not token or "." not in token:
        return None
    body, sig = token.rsplit(".", 1)
    expected = _b64(hmac.new(_secret(), body.encode(), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        data = json.loads(_unb64(body))
    except Exception:
        return None
    if int(data.get("exp", 0)) < time.time():
        return None
    return data.get("uid")


# ── users ───────────────────────────────────────────────────────────────────

def public_user(row) -> dict | None:
    if row is None:
        return None
    return {
        "id": row["id"],
        "email": row["email"],
        "full_name": row["full_name"],
        "role": row["role"],
        "avatar_url": row["avatar_url"],
        "created_at": row["created_at"],
    }


def create_user(email: str, password: str, full_name: str | None = None) -> dict:
    email = (email or "").strip().lower()
    if "@" not in email or "." not in email.split("@")[-1]:
        raise DBError("Enter a valid email address.")
    if len(password or "") < 6:
        raise DBError("Password must be at least 6 characters.")
    with connect() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email = ?", (email,)).fetchone():
            raise DBError("An account with this email already exists.", 409)
        # The very first account becomes admin, so a fresh install has one.
        is_first = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0
        uid, ts = new_id(), now()
        conn.execute(
            "INSERT INTO users (id, email, full_name, password_hash, role, created_at, updated_at)"
            " VALUES (?, ?, ?, ?, ?, ?, ?)",
            (uid, email, (full_name or "").strip() or None, hash_password(password),
             "admin" if is_first else "user", ts, ts),
        )
        return public_user(conn.execute("SELECT * FROM users WHERE id = ?", (uid,)).fetchone())


def authenticate(email: str, password: str) -> dict:
    with connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", ((email or "").strip().lower(),)).fetchone()
    if row is None or not verify_password(password or "", row["password_hash"]):
        raise DBError("Invalid email or password.", 401)
    return public_user(row)


def get_user(user_id: str | None) -> dict | None:
    if not user_id:
        return None
    with connect() as conn:
        return public_user(conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())


def update_user(user_id: str, full_name=None, avatar_url=None) -> dict:
    with connect() as conn:
        if full_name is not None:
            conn.execute("UPDATE users SET full_name = ?, updated_at = ? WHERE id = ?",
                         (full_name.strip() or None, now(), user_id))
        if avatar_url is not None:
            conn.execute("UPDATE users SET avatar_url = ?, updated_at = ? WHERE id = ?",
                         (avatar_url.strip() or None, now(), user_id))
        return public_user(conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone())


def change_password(user_id: str, current: str, new: str) -> None:
    if len(new or "") < 6:
        raise DBError("Password must be at least 6 characters.")
    with connect() as conn:
        row = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user_id,)).fetchone()
        if row is None or not verify_password(current or "", row["password_hash"]):
            raise DBError("Current password is incorrect.", 401)
        conn.execute("UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?",
                     (hash_password(new), now(), user_id))


def reset_password(email: str, new: str) -> dict:
    """Admin tool (command line): set a new password without the old one."""
    if len(new or "") < 6:
        raise DBError("Password must be at least 6 characters.")
    with connect() as conn:
        cur = conn.execute("UPDATE users SET password_hash = ?, updated_at = ? WHERE email = ?",
                           (hash_password(new), now(), email.strip().lower()))
        if cur.rowcount == 0:
            raise DBError(f"No account with email {email}.", 404)
        return public_user(conn.execute("SELECT * FROM users WHERE email = ?", (email.strip().lower(),)).fetchone())


def list_users() -> list[dict]:
    with connect() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY created_at DESC").fetchall()
        counts = dict(conn.execute(
            "SELECT user_id, COUNT(*) FROM road_reports WHERE user_id IS NOT NULL GROUP BY user_id").fetchall())
    out = []
    for r in rows:
        u = public_user(r)
        u["report_count"] = counts.get(r["id"], 0)
        out.append(u)
    return out


def set_role(email: str, role: str) -> dict:
    if role not in ("user", "admin"):
        raise DBError("Role must be 'user' or 'admin'.")
    with connect() as conn:
        cur = conn.execute("UPDATE users SET role = ?, updated_at = ? WHERE email = ?",
                           (role, now(), email.strip().lower()))
        if cur.rowcount == 0:
            raise DBError(f"No account with email {email}.", 404)
        return public_user(conn.execute("SELECT * FROM users WHERE email = ?", (email.strip().lower(),)).fetchone())


# ── geolocation: road patches ──────────────────────────────────────────────

def haversine_m(lat1, lng1, lat2, lng2) -> float:
    """Great-circle distance in metres."""
    r = 6_371_000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def valid_coords(lat, lng) -> bool:
    return (lat is not None and lng is not None and -90 <= lat <= 90 and -180 <= lng <= 180
            and not (lat == 0 and lng == 0))


_ROAD_WORDS = {"road", "rd", "marg", "street", "st", "highway", "hwy", "lane", "ln", "path"}


def road_key(name) -> str | None:
    """'Karve Rd.' and 'karve road' -> 'karve'. None for unnamed roads."""
    words = [w for w in "".join(ch if ch.isalnum() else " " for ch in str(name or "").lower()).split()
             if w not in _ROAD_WORDS]
    key = " ".join(words)
    return key if key and key not in ("unknown",) else None


def find_or_create_area(conn, lat: float, lng: float, road_name=None, city=None) -> str | None:
    if not valid_coords(lat, lng):
        return None
    # Cheap bounding-box pre-filter (~0.01 deg is >1 km), then exact distance.
    candidates = conn.execute(
        "SELECT id, centre_lat, centre_lng, grouping_radius_meters FROM road_areas"
        " WHERE centre_lat BETWEEN ? AND ? AND centre_lng BETWEEN ? AND ?",
        (lat - 0.01, lat + 0.01, lng - 0.01, lng + 0.01),
    ).fetchall()
    best, best_d = None, None
    name = road_key(road_name)
    names = {}
    if name and candidates:
        marks = ",".join("?" * len(candidates))
        names = {r["id"]: road_key(r["road_name"]) for r in conn.execute(
            f"SELECT id, road_name FROM road_areas WHERE id IN ({marks})", [c["id"] for c in candidates]).fetchall()}
    for c in candidates:
        other = names.get(c["id"])
        if name and other and other != name:
            continue   # same spot but a different road (e.g. at a junction): keep segments apart
        d = haversine_m(lat, lng, c["centre_lat"], c["centre_lng"])
        if d <= (c["grouping_radius_meters"] or GROUP_RADIUS_M) and (best_d is None or d < best_d):
            best, best_d = c["id"], d
    if best:
        return best
    aid, ts = new_id(), now()
    conn.execute(
        "INSERT INTO road_areas (id, road_name, city, centre_lat, centre_lng, grouping_radius_meters,"
        " first_observed_date, latest_observed_date, created_at, updated_at)"
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        (aid, (road_name or "").strip() or "Unknown Road", (city or "").strip() or "Unknown City",
         lat, lng, GROUP_RADIUS_M, ts, ts, ts, ts),
    )
    return aid


def refresh_area(conn, area_id: str | None) -> None:
    """Recompute a patch's statistics from its reports (counts, scores, trend)."""
    if not area_id:
        return
    stats = conn.execute(
        "SELECT COUNT(*) n, COUNT(DISTINCT user_id) contributors, MIN(created_at) first_seen,"
        " MAX(created_at) last_seen FROM road_reports WHERE road_area_id = ?", (area_id,)
    ).fetchone()
    scores = [r[0] for r in conn.execute(
        "SELECT road_quality_score FROM road_reports WHERE road_area_id = ? AND road_quality_score IS NOT NULL"
        " ORDER BY created_at DESC, rowid DESC", (area_id,)).fetchall()]
    current = scores[0] if scores else None
    previous = scores[1] if len(scores) > 1 else current
    baseline = sum(scores[1:4]) / len(scores[1:4]) if len(scores) > 1 else None
    if current is None or baseline is None:
        trend = "Insufficient data"
    elif current - baseline < -TREND_THRESHOLD:
        trend = "Deteriorating"
    elif current - baseline > TREND_THRESHOLD:
        trend = "Improving"
    else:
        trend = "Stable"
    label = score_to_category(current)[0] if current is not None else "Good"
    conn.execute(
        "UPDATE road_areas SET report_count = ?, contributor_count = ?,"
        " first_observed_date = COALESCE(?, first_observed_date),"
        " latest_observed_date = COALESCE(?, latest_observed_date),"
        " current_quality_score = ?, previous_quality_score = ?, condition_label = ?, trend_status = ?,"
        " updated_at = ? WHERE id = ?",
        (stats["n"], stats["contributors"], stats["first_seen"], stats["last_seen"],
         current if current is not None else 100.0, previous if previous is not None else 100.0,
         label, trend, now(), area_id),
    )


# ── reports ────────────────────────────────────────────────────────────────

def _num(v):
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def _text(v):
    return v.strip() if isinstance(v, str) and v.strip() else None


def save_report(data: dict, user: dict | None, image_path: str | None, scored: dict | None) -> str:
    """
    Insert one report (+ its detections, road patch and history row).

    data    : fields sent by the frontend (see frontend/src/services/api.js)
    user    : signed-in user or None (anonymous manual report)
    image_path : URL path of the stored photo, e.g. "/uploads/reports/<id>.jpg"
    scored  : scoring.assess() result for analysed reports; None for manual reports

    Safe to call twice with the same id (a retry or double click): the existing
    report is kept and its id returned.
    """
    rid = _text(data.get("id")) or new_id()
    try:
        uuid.UUID(rid)
    except ValueError:
        raise DBError("Invalid report id.")

    lat, lng = _num(data.get("latitude")), _num(data.get("longitude"))
    has_coords = valid_coords(lat, lng)
    source = _text(data.get("location_source")) or ("manual_location" if has_coords else "location_unavailable")
    authenticity = (
        {"browser_gps": "verified_gps", "exif_gps": "exif_unverified", "photo_ocr": "ocr_unverified"}.get(source, "manual_unverified")
        if has_coords else "no_location"
    )
    ts = now()

    with connect() as conn:
        existing = conn.execute("SELECT user_id FROM road_reports WHERE id = ?", (rid,)).fetchone()
        if existing is not None:
            if existing["user_id"] != (user or {}).get("id"):
                raise DBError("A report with this id already exists.", 409)
            return rid

        area_id = find_or_create_area(conn, lat, lng, data.get("location"), data.get("city")) if has_coords else None

        detections = scored["breakdown"] if scored else []
        raw_dets = data.get("detections") if isinstance(data.get("detections"), list) else []
        top = max(detections, key=lambda d: d["deduct"]) if detections else None

        conn.execute(
            "INSERT INTO road_reports (id, user_id, road_area_id, image_url, image_hash, latitude, longitude,"
            " location_source, location_accuracy_meters, authenticity_status, road_quality_score,"
            " quality_category, processing_status, model_version, scoring_version, is_public, name, email,"
            " location, damage_type, description, confidence, detections, capture_time, created_at, updated_at)"
            " VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
            (
                rid, (user or {}).get("id"), area_id, image_path, _text(data.get("image_hash")),
                lat if has_coords else None, lng if has_coords else None,
                source, _num(data.get("location_accuracy_meters")) if has_coords else None, authenticity,
                scored["quality_score"] if scored else None,
                scored["quality_category"] if scored else None,
                "completed", _text(data.get("model_version")),
                scored["scoring_version"] if scored else None,
                # anonymous reports are always public; signed-in users choose
                1 if (user is None or data.get("is_public")) else 0,
                _text(data.get("name")) or (user or {}).get("full_name"),
                _text(data.get("email")) or (user or {}).get("email"),
                _text(data.get("location")),
                top["damage_type"] if top else _text(data.get("damage_type")),
                _text(data.get("description")),
                top["confidence"] if top else None,
                json.dumps([
                    {"class_name": d["class_name"], "damage_type": d["damage_type"], "confidence": d["confidence"],
                     "severity": d["severity"], "affected_area_ratio": d["affected_area_ratio"],
                     "bbox": (raw_dets[d["index"]] or {}).get("bbox") if d["index"] < len(raw_dets) else None}
                    for d in detections
                ]),
                _text(data.get("capture_time")), ts, ts,
            ),
        )

        for d in detections:
            raw = raw_dets[d["index"]] if d["index"] < len(raw_dets) and isinstance(raw_dets[d["index"]], dict) else {}
            bbox = raw.get("bbox") if isinstance(raw.get("bbox"), list) else [0, 0, 0, 0]
            conn.execute(
                "INSERT INTO damage_detections (id, report_id, damage_type, raw_class, confidence, severity,"
                " affected_area_ratio, bbox, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (new_id(), rid, d["damage_type"], d["class_name"], d["confidence"], d["severity"],
                 d["affected_area_ratio"], json.dumps(bbox), ts),
            )

        if area_id and scored:
            score = scored["quality_score"]
            label, color = score_to_category(score)
            conn.execute(
                "INSERT INTO quality_history (id, road_area_id, report_id, quality_score, quality_category,"
                " condition_label, map_color, report_date, damage_summary, created_at)"
                " VALUES (?,?,?,?,?,?,?,?,?,?)",
                (new_id(), area_id, rid, score, label, label, color, ts,
                 json.dumps({dt: sum(1 for x in detections if x["damage_type"] == dt)
                             for dt in {x["damage_type"] for x in detections}}), ts),
            )
        refresh_area(conn, area_id)
    return rid


def _visible_clause(viewer: dict | None, alias: str = "r") -> tuple[str, list]:
    if viewer and viewer.get("role") == "admin":
        return "1=1", []
    if viewer:
        return f"({alias}.is_public = 1 OR {alias}.user_id = ?)", [viewer["id"]]
    return f"{alias}.is_public = 1", []


def _serialize_reports(conn, rows, voter: str | None = None) -> list[dict]:
    """Rows shaped like the old Supabase query (report + profiles + road_areas + damage_detections)."""
    if not rows:
        return []
    ids = [r["id"] for r in rows]
    marks = ",".join("?" * len(ids))
    dets: dict[str, list] = {}
    for d in conn.execute(
        f"SELECT * FROM damage_detections WHERE report_id IN ({marks}) ORDER BY confidence DESC", ids
    ).fetchall():
        dets.setdefault(d["report_id"], []).append({
            "id": d["id"], "damage_type": d["damage_type"], "confidence": d["confidence"],
            "severity": d["severity"], "affected_area_ratio": d["affected_area_ratio"],
            "bbox": json.loads(d["bbox"] or "[0,0,0,0]"), "created_at": d["created_at"],
        })
    votes: dict[str, dict] = {}
    for v in conn.execute(
        f"SELECT report_id, SUM(value = 1) AS c, SUM(value = -1) AS d FROM report_votes"
        f" WHERE report_id IN ({marks}) GROUP BY report_id", ids
    ).fetchall():
        votes[v["report_id"]] = {"confirms": int(v["c"] or 0), "disputes": int(v["d"] or 0)}
    mine: dict[str, int] = {}
    if voter:
        for v in conn.execute(
            f"SELECT report_id, value FROM report_votes WHERE voter = ? AND report_id IN ({marks})", [voter] + ids
        ).fetchall():
            mine[v["report_id"]] = v["value"]
    out = []
    for r in rows:
        item = {k: r[k] for k in r.keys() if k not in ("full_name", "road_name", "city")}
        item["votes"] = {**votes.get(r["id"], {"confirms": 0, "disputes": 0}), "mine": mine.get(r["id"], 0)}
        item["is_public"] = bool(r["is_public"])
        item["detections"] = json.loads(r["detections"] or "[]")
        item["profiles"] = {"full_name": r["full_name"]} if r["user_id"] else None
        item["road_areas"] = {"road_name": r["road_name"], "city": r["city"]} if r["road_area_id"] else None
        item["damage_detections"] = dets.get(r["id"], [])
        out.append(item)
    return out


_REPORT_SELECT = (
    "SELECT r.*, u.full_name, a.road_name, a.city FROM road_reports r"
    " LEFT JOIN users u ON u.id = r.user_id"
    " LEFT JOIN road_areas a ON a.id = r.road_area_id"
)

_SORTABLE = {"created_at", "road_quality_score", "quality_category", "updated_at"}


def list_reports(viewer: dict | None, f: dict) -> tuple[list[dict], int]:
    where, args = _visible_clause(viewer)
    clauses, params = [where], list(args)
    if f.get("quality_category"):
        clauses.append("r.quality_category = ?"); params.append(f["quality_category"])
    if f.get("status"):
        clauses.append("r.processing_status = ?"); params.append(f["status"])
    if f.get("road_area_id"):
        clauses.append("r.road_area_id = ?"); params.append(f["road_area_id"])
    if f.get("has_location"):
        clauses.append("r.latitude IS NOT NULL AND r.longitude IS NOT NULL")
    if f.get("mine") and viewer:
        clauses.append("r.user_id = ?"); params.append(viewer["id"])
    if f.get("search"):
        term = f"%{f['search'].strip()}%"
        clauses.append("(a.road_name LIKE ? OR a.city LIKE ? OR r.location LIKE ? OR r.description LIKE ?)")
        params += [term] * 4
    if f.get("damage_type"):
        clauses.append("EXISTS (SELECT 1 FROM damage_detections d WHERE d.report_id = r.id AND d.damage_type = ?)"
                       " OR r.damage_type = ?")
        clauses[-1] = f"({clauses[-1]})"
        params += [canonical(f["damage_type"])] * 2
    where_sql = " WHERE " + " AND ".join(clauses)

    sort = (f.get("sort") or "-created_at").strip()
    col = sort.lstrip("-")
    direction = "DESC" if sort.startswith("-") or f.get("order") == "desc" else "ASC"
    if f.get("order") == "asc":
        direction = "ASC"
    if col == "votes":   # community score: confirms minus disputes
        order_expr = "(SELECT COALESCE(SUM(v.value), 0) FROM report_votes v WHERE v.report_id = r.id)"
    else:
        order_expr = f"r.{col if col in _SORTABLE else 'created_at'}"
    if col == "road_quality_score":   # unrated reports go last either way
        order_expr = f"(r.road_quality_score IS NULL) ASC, {order_expr}"

    limit = max(1, min(int(f.get("limit") or 50), 5000))
    page = max(1, int(f.get("page") or 1))
    with connect() as conn:
        total = conn.execute(
            "SELECT COUNT(*) FROM road_reports r LEFT JOIN road_areas a ON a.id = r.road_area_id" + where_sql, params
        ).fetchone()[0]
        rows = conn.execute(
            f"{_REPORT_SELECT}{where_sql} ORDER BY {order_expr} {direction}, r.rowid {direction} LIMIT ? OFFSET ?",
            params + [limit, (page - 1) * limit],
        ).fetchall()
        return _serialize_reports(conn, rows, f.get("voter")), total


def get_report(report_id: str, viewer: dict | None, voter: str | None = None) -> dict:
    where, args = _visible_clause(viewer)
    with connect() as conn:
        rows = conn.execute(f"{_REPORT_SELECT} WHERE r.id = ? AND {where}", [report_id] + args).fetchall()
        items = _serialize_reports(conn, rows, voter)
    if not items:
        raise DBError("Report not found.", 404)
    return items[0]


def vote_report(report_id: str, viewer: dict | None, voter: str | None, value) -> dict:
    """Confirm (1), dispute (-1) or clear (0) a vote. One vote per person (or device) per report."""
    if not voter:
        raise DBError("Could not identify the voter.", 400)
    try:
        value = int(value)
    except (TypeError, ValueError):
        raise DBError("Vote must be 1, -1 or 0.")
    if value not in (1, -1, 0):
        raise DBError("Vote must be 1, -1 or 0.")
    get_report(report_id, viewer)   # 404 unless the viewer can see this report
    with connect() as conn:
        if value == 0:
            conn.execute("DELETE FROM report_votes WHERE report_id = ? AND voter = ?", [report_id, voter])
        else:
            conn.execute(
                "INSERT INTO report_votes (report_id, voter, value, created_at) VALUES (?, ?, ?, ?)"
                " ON CONFLICT(report_id, voter) DO UPDATE SET value = excluded.value, created_at = excluded.created_at",
                [report_id, voter, value, now()],
            )
    return get_report(report_id, viewer, voter)["votes"]


def delete_report(report_id: str, viewer: dict | None) -> str | None:
    """Returns the image path so the caller can delete the file."""
    if not viewer:
        raise DBError("Sign in first.", 401)
    with connect() as conn:
        row = conn.execute("SELECT user_id, road_area_id, image_url FROM road_reports WHERE id = ?",
                           (report_id,)).fetchone()
        if row is None:
            raise DBError("Report not found.", 404)
        if viewer.get("role") != "admin" and row["user_id"] != viewer["id"]:
            raise DBError("You can only delete your own reports.", 403)
        conn.execute("DELETE FROM road_reports WHERE id = ?", (report_id,))
        refresh_area(conn, row["road_area_id"])
        return row["image_url"]


def update_report(report_id: str, viewer: dict | None, changes: dict) -> dict:
    if not viewer:
        raise DBError("Sign in first.", 401)
    allowed = {"status", "is_public", "description", "location"}
    sets = {k: v for k, v in changes.items() if k in allowed}
    if "is_public" in sets:
        sets["is_public"] = 1 if sets["is_public"] else 0
    with connect() as conn:
        row = conn.execute("SELECT user_id FROM road_reports WHERE id = ?", (report_id,)).fetchone()
        if row is None:
            raise DBError("Report not found.", 404)
        if viewer.get("role") != "admin" and row["user_id"] != viewer["id"]:
            raise DBError("You can only change your own reports.", 403)
        if sets:
            cols = ", ".join(f"{k} = ?" for k in sets)
            conn.execute(f"UPDATE road_reports SET {cols}, updated_at = ? WHERE id = ?",
                         list(sets.values()) + [now(), report_id])
    return get_report(report_id, viewer)


def list_detections(viewer: dict | None, f: dict) -> list[dict]:
    where, args = _visible_clause(viewer)
    clauses, params = [where], list(args)
    if f.get("damage_type"):
        clauses.append("d.damage_type = ?"); params.append(canonical(f["damage_type"]))
    if f.get("severity"):
        clauses.append("d.severity = ?"); params.append(f["severity"])
    limit = max(1, min(int(f.get("limit") or 100), 10000))
    with connect() as conn:
        rows = conn.execute(
            "SELECT d.*, r.latitude, r.longitude, r.created_at AS report_created_at, a.road_name"
            " FROM damage_detections d JOIN road_reports r ON r.id = d.report_id"
            " LEFT JOIN road_areas a ON a.id = r.road_area_id"
            f" WHERE {' AND '.join(clauses)} ORDER BY d.created_at DESC LIMIT ?", params + [limit]
        ).fetchall()
    return [{
        "id": d["id"], "report_id": d["report_id"], "damage_type": d["damage_type"],
        "confidence": d["confidence"], "severity": d["severity"],
        "affected_area_ratio": d["affected_area_ratio"], "bbox": json.loads(d["bbox"] or "[0,0,0,0]"),
        "created_at": d["created_at"],
        "road_reports": {"id": d["report_id"], "latitude": d["latitude"], "longitude": d["longitude"],
                         "road_areas": {"road_name": d["road_name"]} if d["road_name"] else None},
    } for d in rows]


def _area_dict(r) -> dict:
    a = {k: r[k] for k in r.keys()}
    a["is_public"] = bool(a["is_public"])
    return a


def list_areas(with_reports: bool = False, limit: int = 200) -> list[dict]:
    sql = "SELECT * FROM road_areas"
    if with_reports:
        sql += " WHERE report_count > 0"
    sql += " ORDER BY latest_observed_date DESC LIMIT ?"
    with connect() as conn:
        return [_area_dict(r) for r in conn.execute(sql, (max(1, min(limit, 2000)),)).fetchall()]


def get_area(area_id: str) -> dict:
    with connect() as conn:
        r = conn.execute("SELECT * FROM road_areas WHERE id = ?", (area_id,)).fetchone()
    if r is None:
        raise DBError("Road not found.", 404)
    return _area_dict(r)


def area_history(area_id: str) -> list[dict]:
    with connect() as conn:
        rows = conn.execute(
            "SELECT * FROM quality_history WHERE road_area_id = ? ORDER BY report_date, rowid", (area_id,)).fetchall()
    out = []
    for r in rows:
        h = {k: r[k] for k in r.keys()}
        h["damage_summary"] = json.loads(h["damage_summary"] or "{}")
        out.append(h)
    return out


def list_notifications(user: dict | None) -> list[dict]:
    if not user:
        return []
    with connect() as conn:
        rows = conn.execute("SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50",
                            (user["id"],)).fetchall()
    return [{**{k: r[k] for k in r.keys()}, "is_read": bool(r["is_read"])} for r in rows]


def user_stats(user_id: str) -> dict:
    with connect() as conn:
        reports = conn.execute("SELECT COUNT(*) FROM road_reports WHERE user_id = ?", (user_id,)).fetchone()[0]
        dets = conn.execute(
            "SELECT COUNT(*) FROM damage_detections d JOIN road_reports r ON r.id = d.report_id WHERE r.user_id = ?",
            (user_id,)).fetchone()[0]
    return {"reports": reports, "detections": dets}


# ── command line ────────────────────────────────────────────────────────────

if __name__ == "__main__":
    init_db()
    try:
        if len(sys.argv) == 3 and sys.argv[1] in ("make-admin", "make-user"):
            u = set_role(sys.argv[2], "admin" if sys.argv[1] == "make-admin" else "user")
            print(f"{u['email']} is now {u['role']}.")
        elif len(sys.argv) == 4 and sys.argv[1] == "reset-password":
            u = reset_password(sys.argv[2], sys.argv[3])
            print(f"Password changed for {u['email']}.")
        else:
            print(__doc__)
    except DBError as exc:
        print(f"Error: {exc}")
        sys.exit(1)
