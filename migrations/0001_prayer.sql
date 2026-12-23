CREATE TABLE prayer_requests (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  subject TEXT NOT NULL,
  context TEXT NOT NULL,
  groups_json TEXT NOT NULL,
  labels_json TEXT NOT NULL,
  passage_json TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'answered', 'paused', 'archived')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_prayed_at TEXT,
  answered_at TEXT
);
CREATE INDEX prayer_requests_owner ON prayer_requests(user_id, status);
CREATE TABLE prayer_updates (
  id TEXT PRIMARY KEY,
  prayer_id TEXT NOT NULL REFERENCES prayer_requests(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX prayer_updates_owner ON prayer_updates(user_id, prayer_id);
CREATE TABLE prayer_events (
  id TEXT PRIMARY KEY,
  prayer_id TEXT NOT NULL REFERENCES prayer_requests(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);
CREATE INDEX prayer_events_owner ON prayer_events(user_id, prayer_id);
CREATE TABLE prayer_daily_focus (
  user_id TEXT NOT NULL,
  local_date TEXT NOT NULL,
  ids_json TEXT NOT NULL,
  PRIMARY KEY (user_id, local_date)
);
