# Penguin DB

Apex provisioned Penguin DB: a deterministic local-first PGlite (Postgres-compatible) database with a real console, serverless-ready handler and local object storage. It needs no cloud account and no secrets.

## Commands

- `npm run apex:db` — start the local server sidecar on port 5544.
- Open the Penguin DB console from the chat toolbar, Settings → Penguin DB, or visit `/_apex/db` on the database preview.
- `GET /_apex/db/api/health` confirms the sidecar is ready and reports the configured Penguin name and mode.
- `GET /_apex/db/api/schema` returns tables, columns, keys and relationships for Penguin and the generated app.
- `GET /_apex/db/api/penguin/config` returns the secret-free setup config.

## Files

- `penguin.config.json` — secret-free setup: name, server/serverless mode, local location, permissions and buckets.
- `server/apex-db.mjs` — PGlite sidecar with health, console, schema, tables, rows, read-only query, review-first row mutation, bucket/file APIs and dump endpoints. It also exports `penguinHandler` for serverless use.
- `server/penguin-serverless.mjs` — Node-compatible serverless handler adapter. Hosting is Connectable until a provider is configured.
- `src/apexDb.ts` — typed client for the HTTP API, including `apexDbSchema()`, `apexDbMutate()` and `apexPenguinUpload()`. Point it at the database preview URL with `VITE_APEX_DB_URL` or `configureApexDb({ baseUrl })` when the app runs on another port.
- `db/migrations/*.sql` — schema. Add new numbered files; do not rewrite existing migrations.
- `db/seed.sql` — sample data, applied once.
- `.env.example` — non-secret local overrides.

Data lives in `.apex-db/pgdata` and uploaded objects live in `.apex-db/storage`. Apex adds `.apex-db/` to the generated project's `.gitignore` so runtime state is never treated as a portable artifact.

Queries are read-only. Row changes require an exact fingerprint and an explicit confirmation in the console; Apex never auto-applies them. Schema changes belong in migration files, not in the console.
