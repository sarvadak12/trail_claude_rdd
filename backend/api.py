"""
RoadWatch REST API (accounts, reports, road history) — mounted at /api by app.py.

Written with Starlette (the framework FastAPI is built on) so it can be tested
without loading the YOLO model. Every response is JSON.

Auth: POST /api/auth/login returns a token; send it as
      Authorization: Bearer <token>
"""

from __future__ import annotations

import io
import json
import os

from PIL import Image, ImageOps
from starlette.applications import Starlette
from starlette.concurrency import run_in_threadpool
from starlette.requests import Request
from starlette.responses import JSONResponse
from starlette.routing import Route

import db
import deterioration
import osm_match
from scoring import assess

UPLOAD_DIR = os.getenv("ROADWATCH_UPLOADS", os.path.join(db.HERE, "uploads"))
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_IMAGE_SIDE = 2560


def ok(data, status: int = 200) -> JSONResponse:
    return JSONResponse(data, status_code=status)


def fail(message: str, status: int = 400) -> JSONResponse:
    return JSONResponse({"detail": message}, status_code=status)


def current_user(request: Request) -> dict | None:
    header = request.headers.get("authorization", "")
    token = header[7:].strip() if header.lower().startswith("bearer ") else None
    return db.get_user(db.read_token(token))


def absolute(request: Request, path: str | None) -> str | None:
    """Stored image paths are relative (/uploads/...); hand out full URLs."""
    if not path or path.startswith("http"):
        return path
    return str(request.base_url).rstrip("/") + path


def with_urls(request: Request, report: dict) -> dict:
    report["image_url"] = absolute(request, report.get("image_url"))
    report["annotated_image_url"] = absolute(request, report.get("annotated_image_url"))
    return report


def guarded(handler):
    """Turn DBError / bad input into clean JSON errors."""
    async def wrapper(request: Request):
        try:
            return await handler(request)
        except db.DBError as exc:
            return fail(str(exc), exc.status)
        except (ValueError, json.JSONDecodeError) as exc:
            return fail(f"Invalid request: {exc}", 400)
    return wrapper


async def body_json(request: Request) -> dict:
    try:
        data = await request.json()
    except Exception:
        raise db.DBError("Send a JSON body.")
    if not isinstance(data, dict):
        raise db.DBError("Send a JSON object.")
    return data


# ── auth ────────────────────────────────────────────────────────────────────

@guarded
async def register(request: Request):
    data = await body_json(request)
    user = db.create_user(data.get("email"), data.get("password"), data.get("full_name"))
    return ok({"token": db.make_token(user["id"]), "user": user}, 201)


@guarded
async def login(request: Request):
    data = await body_json(request)
    user = db.authenticate(data.get("email"), data.get("password"))
    return ok({"token": db.make_token(user["id"]), "user": user})


@guarded
async def me(request: Request):
    user = current_user(request)
    if not user:
        return fail("Not signed in.", 401)
    if request.method == "PATCH":
        data = await body_json(request)
        user = db.update_user(user["id"], data.get("full_name"), data.get("avatar_url"))
    return ok({**user, **db.user_stats(user["id"])})


@guarded
async def password(request: Request):
    user = current_user(request)
    if not user:
        return fail("Not signed in.", 401)
    data = await body_json(request)
    db.change_password(user["id"], data.get("current_password"), data.get("new_password"))
    return ok({"ok": True})


# ── reports ────────────────────────────────────────────────────────────────

def _store_image(raw: bytes, report_id: str) -> str:
    if len(raw) > MAX_IMAGE_BYTES * 3:
        raise db.DBError("Image is too large (limit about 24 MB before compression).", 413)
    try:
        img = Image.open(io.BytesIO(raw))
        img = ImageOps.exif_transpose(img).convert("RGB")
    except Exception:
        raise db.DBError("The uploaded file is not a readable image.")
    img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
    folder = os.path.join(UPLOAD_DIR, "reports")
    os.makedirs(folder, exist_ok=True)
    name = f"{report_id}.jpg"
    img.save(os.path.join(folder, name), "JPEG", quality=85)
    return f"/uploads/reports/{name}"


def voter_key(request: Request, viewer: dict | None) -> str | None:
    """Signed-in users vote as themselves; visitors by a random device id the browser keeps."""
    if viewer:
        return f"u:{viewer['id']}"
    device = (request.headers.get("x-roadwatch-device") or "").strip()
    return f"d:{device[:64]}" if len(device) >= 16 else None


def _flag(value) -> bool:
    return str(value).lower() in ("1", "true", "yes")


@guarded
async def reports(request: Request):
    viewer = current_user(request)

    if request.method == "GET":
        q = request.query_params
        filters = {k: q.get(k) for k in ("quality_category", "status", "road_area_id", "search",
                                          "damage_type", "page", "limit", "sort", "order")}
        filters["has_location"] = _flag(q.get("has_location"))
        filters["mine"] = _flag(q.get("mine"))
        filters["voter"] = voter_key(request, viewer)
        items, total = db.list_reports(viewer, filters)
        return ok({"items": [with_urls(request, r) for r in items], "total": total})

    # POST: multipart form with a "data" JSON field and an optional "image" file.
    form = await request.form()
    try:
        data = json.loads(form.get("data") or "{}")
    except json.JSONDecodeError:
        raise db.DBError("The 'data' field must be JSON.")
    if not isinstance(data, dict):
        raise db.DBError("The 'data' field must be a JSON object.")

    kind = data.get("kind", "manual")
    scored = None
    if kind == "analysis":
        if not viewer:
            return fail("Sign in to save this report to Road History.", 401)
        dets = data.get("detections") if isinstance(data.get("detections"), list) else []
        clean = []
        for d in dets:
            if not isinstance(d, dict):
                continue
            name = d.get("class_name") or d.get("damage_type") or d.get("type")
            if not name:
                continue
            item = {"class_name": str(name), "confidence": float(d.get("confidence") or 0),
                    "affected_area_ratio": float(d.get("affected_area_ratio") or 0),
                    "bbox": d.get("bbox")}
            poly = d.get("polygon")
            if isinstance(poly, list) and len(poly) >= 3 and all(
                    isinstance(p, (list, tuple)) and len(p) == 2 and all(isinstance(v, (int, float)) for v in p) for p in poly):
                item["polygon"] = [[float(x), float(y)] for x, y in poly[:200]]   # for the damaged-area coverage
            clean.append(item)
        data["detections"] = clean
        # Score is recomputed here from the detections, so it always follows scoring.py.
        scored = assess(clean)

    rid = data.get("id") or db.new_id()
    data["id"] = rid
    image_path = None
    upload = form.get("image")
    if upload is not None and hasattr(upload, "read"):
        raw = await upload.read()
        if raw:
            image_path = _store_image(raw, rid)

    # Road + address are resolved on the server (OSM road-segment match, then address lookup, then the
    # name the app sent). Done before the database write so slow lookups never hold the database lock.
    resolved = None
    lat, lng = db._num(data.get("latitude")), db._num(data.get("longitude"))
    if db.valid_coords(lat, lng):
        hints = {k: data[k] for k in ("road", "road_name_source", "locality", "city", "district", "state",
                                       "postcode", "full_address", "location") if k in data}
        resolved = await run_in_threadpool(osm_match.resolve_location, lat, lng, hints)

    rid = db.save_report(data, viewer, image_path, scored, resolved)
    return ok(with_urls(request, db.get_report(rid, viewer)), 201)


@guarded
async def report_detail(request: Request):
    viewer = current_user(request)
    rid = request.path_params["report_id"]
    if request.method == "DELETE":
        path = db.delete_report(rid, viewer)
        if path and path.startswith("/uploads/"):
            file_path = os.path.join(UPLOAD_DIR, path[len("/uploads/"):].replace("/", os.sep))
            if os.path.isfile(file_path):
                os.remove(file_path)
        return ok({"ok": True})
    if request.method == "PATCH":
        return ok(with_urls(request, db.update_report(rid, viewer, await body_json(request))))
    return ok(with_urls(request, db.get_report(rid, viewer, voter_key(request, viewer))))


@guarded
async def report_vote(request: Request):
    viewer = current_user(request)
    body = await body_json(request)
    votes = db.vote_report(request.path_params["report_id"], viewer, voter_key(request, viewer), body.get("value"))
    return ok(votes)


@guarded
async def deterioration_view(request: Request):
    """Every road segment with its report history, trend and forecast (see deterioration.py)."""
    viewer = current_user(request)
    return ok({"segments": deterioration.segments(viewer, lambda p: absolute(request, p)),
               "repair_line": deterioration.REPAIR_LINE})


@guarded
async def detections(request: Request):
    q = request.query_params
    return ok(db.list_detections(current_user(request),
                                 {"damage_type": q.get("damage_type"), "severity": q.get("severity"),
                                  "limit": q.get("limit")}))


# ── road patches ───────────────────────────────────────────────────────────

@guarded
async def areas(request: Request):
    q = request.query_params
    items = db.list_areas(_flag(q.get("with_reports")), int(q.get("limit") or 200))
    viewer = current_user(request)
    if not viewer or viewer.get("role") != "admin":
        for a in items:
            a.pop("renamed_by", None)          # internal user id: admins only
    return ok(items)


def require_admin(request: Request) -> dict:
    """Server-side admin check (hiding a button in React is not security)."""
    viewer = current_user(request)
    if not viewer:
        raise db.DBError("Sign in first.", 401)
    if viewer.get("role") != "admin":
        raise db.DBError("Admins only.", 403)
    return viewer


@guarded
async def area_detail(request: Request):
    aid = request.path_params["area_id"]
    if request.method == "PATCH":
        # Admin rename: {"road_name": "..."} (locks the name), optional "city", or {"name_locked": false} to unlock.
        viewer = require_admin(request)
        body = await body_json(request)
        locked = body.get("name_locked")
        return ok(db.rename_area(aid, viewer, road_name=body.get("road_name"), city=body.get("city"),
                                 locked=None if locked is None else bool(locked)))
    return ok({**db.get_area(aid), "history": db.area_history(aid)})


@guarded
async def area_rematch(request: Request):
    """Admin: run the OpenStreetMap road match again for a patch (a locked name is kept)."""
    viewer = require_admin(request)
    return ok(await run_in_threadpool(db.rematch_area, request.path_params["area_id"], viewer))


# ── misc ───────────────────────────────────────────────────────────────────

@guarded
async def notifications(request: Request):
    return ok(db.list_notifications(current_user(request)))


@guarded
async def users(request: Request):
    viewer = current_user(request)
    if not viewer or viewer.get("role") != "admin":
        return fail("Admins only.", 403)
    return ok(db.list_users())


routes = [
    Route("/auth/register", register, methods=["POST"]),
    Route("/auth/login", login, methods=["POST"]),
    Route("/auth/me", me, methods=["GET", "PATCH"]),
    Route("/auth/password", password, methods=["POST"]),
    Route("/reports", reports, methods=["GET", "POST"]),
    Route("/reports/{report_id}", report_detail, methods=["GET", "PATCH", "DELETE"]),
    Route("/reports/{report_id}/vote", report_vote, methods=["POST"]),
    Route("/detections", detections, methods=["GET"]),
    Route("/deterioration", deterioration_view, methods=["GET"]),
    Route("/road-areas", areas, methods=["GET"]),
    Route("/road-areas/{area_id}", area_detail, methods=["GET", "PATCH"]),
    Route("/road-areas/{area_id}/rematch", area_rematch, methods=["POST"]),
    Route("/notifications", notifications, methods=["GET"]),
    Route("/users", users, methods=["GET"]),
]

db.init_db()
os.makedirs(UPLOAD_DIR, exist_ok=True)
api_app = Starlette(routes=routes)
