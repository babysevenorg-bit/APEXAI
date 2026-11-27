# Penguin Demo — full-stack fixture

This fixture is generated from Apex's Penguin DB kit, then extended with a real browser app and one Node server. It exists
so every Penguin surface can be exercised locally without a cloud account, a secret, or a mock.

## Run

```bash
cd evals/fixtures/penguin-fullstack
npm install
npm start
```

Open <http://localhost:3000>. The same process serves:

- `/` — the full-stack browser UI (`public/index.html`)
- `/_apex/db` — the real Penguin DB console from `server/apex-db.mjs`
- `/app-api/api/*` — the generated review-first database API, rewritten onto `/_apex/db/api/*`

`npm run apex:db` still starts the standalone PGlite sidecar on port 5544 when Apex needs the native console separately.

## What is real

- **Setup** — `penguin.config.json` holds only name, mode, location, permissions and buckets. The UI shows the live config.
- **Schema** — `db/migrations/0001_init.sql` and `0002_fullstack.sql` create `demo_profiles`, `demo_notes`, the
  `profile_id` foreign key, `owner` fields and `penguin_buckets` / `penguin_objects`.
- **Seed** — `db/seed.sql` adds Ada Lovelace and a note that points to her profile.
- **Rows** — the UI lists real rows, joins notes to profiles in the browser, and adds rows through the review flow.
- **Review-first writes** — `/app-api/api/mutate` returns exact SQL, a fingerprint and a confirmation. Nothing is applied
  until the same payload is sent back with both fields. Apex refuses to overwrite existing migrations.
- **Storage** — buckets and files are real. Uploads write to `.apex-db/storage/<bucket>/…` and metadata to
  `penguin_objects`; downloads stream the stored bytes.
- **Permissions** — row ownership and private buckets are enforced as local-development metadata. Auth/users stays
  Connectable; no users or credentials are invented.
- **Server / serverless** — `server/apex-db.mjs` exports `penguinHandler`; `server/penguin-serverless.mjs` re-exports it
  for a Node-compatible serverless runtime. Hosting is Connectable until a provider is configured.
- **Read-only SQL** — the SQL editor runs one `SELECT`/`WITH`/`SHOW`/`EXPLAIN`/`VALUES` statement; writes go to migrations
  or the review flow.
- **Typed client** — `src/apexDb.ts` and `src/demo.ts` show schema, mutation, bucket and upload calls with
  `configureApexDb({ baseUrl: '/app-api' })`.

## Verify

```bash
node ../../evals/run.mjs . penguin-fullstack-001
curl http://localhost:3000/app-api/api/health
curl http://localhost:3000/app-api/api/penguin/config
curl http://localhost:3000/app-api/api/schema
```

No `nvapi-...` key, API password or cloud token is present in this fixture.
