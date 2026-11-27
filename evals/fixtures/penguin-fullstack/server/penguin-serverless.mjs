/*
 * Penguin DB serverless adapter (Apex-owned).
 * Deploy this handler to a Node-compatible serverless runtime. Cloud hosting,
 * secrets and provisioned databases are Connectable until a provider is set up;
 * local development uses the real PGlite sidecar on port 5544.
 */
import { penguinHandler } from './apex-db.mjs';

export const handler = penguinHandler;
export default handler;
export const config = { runtime: 'nodejs20.x' };
