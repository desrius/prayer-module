CREATE TABLE prayer_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  source TEXT NOT NULL CHECK (source IN ('daily', 'shuffle', 'collection', 'manual')),
  local_date TEXT
);
CREATE INDEX prayer_sessions_owner ON prayer_sessions(user_id, started_at);
CREATE TABLE prayer_session_items (
  session_id TEXT NOT NULL REFERENCES prayer_sessions(id) ON DELETE CASCADE,
  prayer_id TEXT NOT NULL REFERENCES prayer_requests(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  result TEXT NOT NULL DEFAULT 'not_marked' CHECK (result IN ('prayed', 'skipped', 'not_marked')),
  marked_at TEXT,
  PRIMARY KEY (session_id, prayer_id)
);
ALTER TABLE prayer_events ADD COLUMN session_id TEXT REFERENCES prayer_sessions(id) ON DELETE SET NULL;
