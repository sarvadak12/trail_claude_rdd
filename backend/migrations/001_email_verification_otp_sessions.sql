-- RoadWatch migration 001: email verification, sign-in codes (OTP) and server-side sessions.
--
-- You normally do NOT run this file by hand: the backend applies the same changes automatically on start
-- (db.init_db -> SCHEMA + migrate), backs up the database first when it holds data, and the step is safe
-- to repeat. To apply it without starting the server:
--     cd backend
--     python db.py migrate
--
-- This file documents exactly what changes. Nothing is dropped, rewritten or deleted:
-- existing users, reports, road areas, detections and history keep their ids and data.
--
-- NOTE: SQLite has no "ADD COLUMN IF NOT EXISTS", so the two ALTER TABLE lines below fail harmlessly
-- ("duplicate column name") if they were already applied. `python db.py migrate` checks first instead.

-- 1. users: verification status. Existing accounts start unverified (0); signing in sends them a
--    verification code, so they keep their account, password and reports.
ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN email_verified_at TEXT;

-- 2. One-time codes (verification code + link, sign-in code). Only keyed hashes are stored.
CREATE TABLE IF NOT EXISTS auth_codes (
  id                   TEXT PRIMARY KEY,
  user_id              TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose              TEXT NOT NULL CHECK (purpose IN ('verify_email', 'login')),
  code_hash            TEXT NOT NULL,
  link_hash            TEXT,
  attempts             INTEGER NOT NULL DEFAULT 0,
  send_count           INTEGER NOT NULL DEFAULT 1,
  expires_at           REAL NOT NULL,
  challenge_expires_at REAL NOT NULL,
  last_sent_at         REAL NOT NULL,
  consumed_at          TEXT,
  invalidated_at       TEXT,
  invalidated_reason   TEXT,
  created_at           TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_codes_user_idx ON auth_codes (user_id, purpose, created_at);
CREATE INDEX IF NOT EXISTS auth_codes_link_idx ON auth_codes (link_hash);

-- 3. Server-side sessions: a token works only while its row exists, is not revoked and has not expired.
CREATE TABLE IF NOT EXISTS auth_sessions (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL,
  expires_at   REAL NOT NULL,
  revoked_at   TEXT,
  user_agent   TEXT
);
CREATE INDEX IF NOT EXISTS auth_sessions_user_idx ON auth_sessions (user_id);

-- 4. Rate-limit log (code emails sent, failed passwords). Rows older than a day are removed automatically.
CREATE TABLE IF NOT EXISTS auth_events (
  key   TEXT NOT NULL,
  kind  TEXT NOT NULL,
  at    REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_events_idx ON auth_events (key, kind, at);

-- 5. Faster duplicate-photo check per user.
CREATE INDEX IF NOT EXISTS road_reports_user_hash_idx ON road_reports (user_id, image_hash);
