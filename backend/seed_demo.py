"""
Demo public reports for RoadWatch (for presentations and screenshots).

    python seed_demo.py            add 8 demo reports with photos and community votes
    python seed_demo.py --remove   delete them again

Safe to run twice: demo reports have fixed ids, so nothing is duplicated.
Scores are computed with the real scoring (scoring.py) from the demo detections.
Run it from the backend folder while the server is stopped or running.
"""

import os
import shutil
import sys
import uuid
from datetime import datetime, timedelta, timezone

import db
from scoring import assess

HERE = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.getenv("ROADWATCH_UPLOADS", os.path.join(db.HERE, "uploads"))
NS = uuid.UUID("6f1c2d1e-0d7a-4c1e-9a55-2a7e0b9d0001")


def box(cls, x, y, w, h, conf=0.78):
    """Detection with a top-left normalised box (percent inputs) and its area ratio."""
    return {"class_name": cls, "confidence": conf, "affected_area_ratio": round(w * h / 10000, 4),
            "bbox": [x / 100, y / 100, w / 100, h / 100]}


# photo, road, area text, city, lat, lng, reporter, hours ago, (confirms, disputes), detections
DEMO = [
    ("p1.jpg", "FC Road", "FC Road, Shivajinagar, Pune, Maharashtra 411005", "Pune", 18.5236, 73.8414, "Aarav K.", 2, (24, 2),
     [box("D40_pothole", 30, 26, 52, 48, .91), box("D20_alligator_crack", 5, 62, 36, 30, .74)]),
    ("p2.jpg", "Western Express Highway", "Andheri East, Mumbai, Maharashtra 400069", "Mumbai", 19.1136, 72.8697, "Priya S.", 5, (11, 1),
     [box("D40_pothole", 18, 30, 50, 45, .88), box("D40_pothole", 62, 12, 30, 26, .69)]),
    ("d1.jpg", "MG Road", "Shanthala Nagar, Bengaluru, Karnataka 560001", "Bengaluru", 12.9755, 77.6068, "Rohit M.", 20, (7, 1),
     [box("D40_pothole", 42, 48, 30, 20, .64), box("D00_longitudinal_crack", 16, 40, 12, 52, .58)]),
    ("p3.jpg", "Karve Road", "Kothrud, Pune, Maharashtra 411038", "Pune", 18.5039, 73.8166, "Sneha P.", 26, (15, 3),
     [box("D20_alligator_crack", 8, 24, 62, 44, .83), box("D40_pothole", 40, 50, 38, 36, .77)]),
    ("r1.jpg", "Pune-Solapur Highway", "Hadapsar, Pune, Maharashtra 411028", "Pune", 18.5089, 73.9260, "Vikram J.", 50, (6, 0),
     []),
    ("f1.jpg", "Sinhagad Ghat Road", "Donje, Pune, Maharashtra 411025", "Pune", 18.3667, 73.7550, "Neha D.", 75, (4, 2),
     [box("D10_transverse_crack", 30, 40, 40, 14, .61)]),
    ("p4.jpg", "Linking Road", "Bandra West, Mumbai, Maharashtra 400050", "Mumbai", 19.0646, 72.8336, "Imran S.", 98, (31, 4),
     [box("D40_pothole", 8, 24, 46, 44, .9), box("D40_pothole", 58, 30, 30, 34, .81), box("D44_other_corruption", 36, 72, 28, 20, .55)]),
    ("p2.jpg", "Baner Road", "Baner, Pune, Maharashtra 411045", "Pune", 18.5590, 73.7868, "Kavya R.", 170, (3, 12),
     [box("D40_pothole", 18, 30, 50, 45, .72)]),
]


def demo_id(i: int) -> str:
    return str(uuid.uuid5(NS, f"demo-report-{i}"))


def remove():
    ids = [demo_id(i) for i in range(len(DEMO))]
    with db.connect() as conn:
        areas = {r["road_area_id"] for r in conn.execute(
            f"SELECT road_area_id FROM road_reports WHERE id IN ({','.join('?' * len(ids))})", ids).fetchall()}
        conn.execute(f"DELETE FROM road_reports WHERE id IN ({','.join('?' * len(ids))})", ids)
        for a in areas - {None}:
            db.refresh_area(conn, a)
    for rid in ids:
        path = os.path.join(UPLOAD_DIR, "reports", f"{rid}.jpg")
        if os.path.isfile(path):
            os.remove(path)
    print("Demo reports removed.")


def add():
    db.init_db()
    os.makedirs(os.path.join(UPLOAD_DIR, "reports"), exist_ok=True)
    now = datetime.now(timezone.utc)
    added = 0
    for i, (photo, road, area, city, lat, lng, who, hours, (confirms, disputes), dets) in enumerate(DEMO):
        rid = demo_id(i)
        with db.connect() as conn:
            if conn.execute("SELECT 1 FROM road_reports WHERE id = ?", (rid,)).fetchone():
                continue
        shutil.copyfile(os.path.join(HERE, "demo", photo), os.path.join(UPLOAD_DIR, "reports", f"{rid}.jpg"))
        data = {"id": rid, "kind": "analysis", "latitude": lat, "longitude": lng, "location_source": "browser_gps",
                "location": road, "city": city, "is_public": True, "name": who, "detections": dets,
                "description": area, "model_version": "demo"}
        db.save_report(data, None, f"/uploads/reports/{rid}.jpg", assess(dets))
        when = (now - timedelta(hours=hours)).isoformat(timespec="milliseconds")
        with db.connect() as conn:
            conn.execute("UPDATE road_reports SET location = ?, created_at = ?, updated_at = ? WHERE id = ?",
                         (area, when, when, rid))
            conn.execute("UPDATE quality_history SET report_date = ?, created_at = ? WHERE report_id = ?", (when, when, rid))
            for k in range(confirms + disputes):
                conn.execute("INSERT OR IGNORE INTO report_votes (report_id, voter, value, created_at) VALUES (?,?,?,?)",
                             (rid, f"d:demo-voter-{k:03d}", 1 if k < confirms else -1, when))
        added += 1
    print(f"Added {added} demo report(s). Open the Reports page to see them." if added else "Demo reports are already there.")


if __name__ == "__main__":
    remove() if "--remove" in sys.argv else add()
