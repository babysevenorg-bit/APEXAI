import { describe, expect, it } from 'vitest';
import routes from './routes';

describe('database connector routes', () => {
  it('registers status, credential, query and migration routes', () => {
    const registered = new Map(routes.map((route) => [route.file, route.path]));

    expect(registered.get('routes/api.database.ts')).toBe('/api/database');
    expect(registered.get('routes/api.database.$connector.ts')).toBe('/api/database/:connector');
    expect(registered.get('routes/api.database.$connector.query.ts')).toBe('/api/database/:connector/query');
    expect(registered.get('routes/api.database.$connector.migrate.ts')).toBe('/api/database/:connector/migrate');
  });
});
