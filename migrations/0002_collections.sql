CREATE TABLE prayer_collections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('context', 'group', 'label')),
  name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (user_id, type, name COLLATE NOCASE)
);
