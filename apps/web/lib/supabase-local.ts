/**
 * Supabase local endpoints for the Apex bridge.
 *
 * Defaults match `supabase start` on the host: Postgres on 54322, the REST/Auth
 * API on 54321 and Studio on 54323. `SUPABASE_DB_URL` overrides the database
 * connection for a different local stack or a connected project.
 *
 * The connection string is server-only. It is never returned to the browser and
 * never included in an error message.
 */
const DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";

function trimUrl(value: string | undefined, fallback: string): string {
  const trimmed = value?.trim();

  return (trimmed || fallback).replace(/\/+$/, "");
}

export const supabaseLocal = {
  databaseUrl: process.env.SUPABASE_DB_URL?.trim() || DEFAULT_DATABASE_URL,
  studioUrl: trimUrl(process.env.SUPABASE_STUDIO_URL, "http://localhost:54323"),
  apiUrl: trimUrl(process.env.SUPABASE_API_URL, "http://localhost:54321")
};
