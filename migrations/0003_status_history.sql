ALTER TABLE prayer_events ADD COLUMN event_type TEXT NOT NULL DEFAULT 'prayed';
ALTER TABLE prayer_events ADD COLUMN status TEXT;
