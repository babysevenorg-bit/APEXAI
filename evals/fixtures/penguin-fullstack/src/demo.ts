/*
 * Typed-client example for the same API the browser UI uses. Configure the
 * generated client for the full-stack server prefix; no key is supplied.
 */
import {
  apexDbMutate,
  apexDbSchema,
  apexPenguinBuckets,
  apexPenguinConfig,
  apexPenguinUpload,
  configureApexDb,
} from './apexDb';

configureApexDb({ baseUrl: '/app-api' });

export async function inspectPenguinDemo() {
  const [config, buckets, schema] = await Promise.all([
    apexPenguinConfig(),
    apexPenguinBuckets(),
    apexDbSchema(),
  ]);

  return {
    name: config.name,
    mode: config.mode,
    buckets: buckets.buckets,
    tables: schema.map((table) => ({
      name: table.name,
      foreignKeys: table.columns.flatMap((column) => column.foreignKeys),
      ownerColumns: table.columns.filter((column) => column.name === 'owner').map((column) => column.name),
    })),
  };
}

export async function insertReviewedProfile(handle: string, displayName: string, owner = 'local') {
  // The first call only returns the exact SQL and fingerprint; it applies nothing.
  const review = await apexDbMutate({
    operation: 'INSERT',
    table: 'demo_profiles',
    values: { handle, display_name: displayName, owner },
  });

  if ('requiresConfirmation' in review) {
    return review;
  }

  return apexDbMutate({
    operation: 'INSERT',
    table: 'demo_profiles',
    values: { handle, display_name: displayName, owner },
    fingerprint: review.fingerprint,
    confirmation: `Apex reviewed this INSERT on demo_profiles (${review.fingerprint}).`,
  });
}

export async function saveDemoFile(bucket: string, name: string, content: string, owner = 'local') {
  return apexPenguinUpload({ bucket, name, content, contentType: 'text/plain; charset=utf-8', owner });
}
