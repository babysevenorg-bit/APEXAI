-- Penguin Demo registration table. Append-only; never rewrite an earlier migration.
-- The sidecar applies this file on startup, including for databases that already
-- ran 0001 and 0002, so the local preview gains the registration table in place.
CREATE TABLE IF NOT EXISTS penguin_users (
  id SERIAL PRIMARY KEY,
  handle TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT 'local',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Idempotent demo row: only profile fields, never a password or provider key.
INSERT INTO penguin_users (handle, email, display_name, owner)
VALUES ('penguin-learner', 'learner@penguin.local', 'Penguin Learner', 'local')
ON CONFLICT (handle) DO NOTHING;
