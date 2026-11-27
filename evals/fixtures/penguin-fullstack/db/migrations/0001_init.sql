-- Penguin DB starter schema.
-- Add project-specific migrations as new numbered files in db/migrations;
-- never rewrite a migration that has already shipped.
CREATE TABLE IF NOT EXISTS apex_notes (
  id SERIAL PRIMARY KEY,
  title TEXT NOT NULL UNIQUE,
  body TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS penguin_buckets (
  name TEXT PRIMARY KEY,
  is_private BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS penguin_objects (
  id SERIAL PRIMARY KEY,
  bucket TEXT NOT NULL REFERENCES penguin_buckets(name) ON DELETE CASCADE,
  object_name TEXT NOT NULL,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  size_bytes INTEGER NOT NULL DEFAULT 0,
  owner TEXT NOT NULL DEFAULT 'local',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (bucket, object_name)
);
