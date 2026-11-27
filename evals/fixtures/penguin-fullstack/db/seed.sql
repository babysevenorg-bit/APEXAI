-- Penguin DB sample data. Safe to rerun; the sidecar applies it once.
INSERT INTO apex_notes (title, body) VALUES
  ('Welcome to Penguin DB', 'This row came from db/seed.sql in your local PGlite database.')
ON CONFLICT (title) DO NOTHING;

INSERT INTO demo_profiles (handle, display_name, owner) VALUES
  ('ada', 'Ada Lovelace', 'local')
ON CONFLICT (handle) DO NOTHING;

INSERT INTO demo_notes (profile_id, title, body, owner)
SELECT id, 'First Penguin note', 'Relationships are real: this note belongs to Ada.', 'local'
FROM demo_profiles
WHERE handle = 'ada'
  AND NOT EXISTS (SELECT 1 FROM demo_notes WHERE title = 'First Penguin note');
