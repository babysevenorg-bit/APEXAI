-- Penguin Demo full-stack tables. Append-only migration; never rewrite 0001.
CREATE TABLE IF NOT EXISTS demo_profiles (
  id SERIAL PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT 'local',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS demo_notes (
  id SERIAL PRIMARY KEY,
  profile_id INTEGER NOT NULL REFERENCES demo_profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  owner TEXT NOT NULL DEFAULT 'local',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS demo_notes_profile_idx ON demo_notes(profile_id);
