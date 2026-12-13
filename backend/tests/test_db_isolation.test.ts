import { config, resolveDatabaseUrl } from '../src/config/env';
import { query } from '../src/db';

describe('Issue 2 — Test Database Isolation (DATABASE_URL_TEST)', () => {
  it('1. Refuses to run in test mode when DATABASE_URL_TEST is missing or empty', () => {
    expect(() =>
      resolveDatabaseUrl({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/smartbite',
      })
    ).toThrow(/DATABASE_URL_TEST/);

    expect(() =>
      resolveDatabaseUrl({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://user:pass@localhost:5432/smartbite',
        DATABASE_URL_TEST: '   ',
      })
    ).toThrow(/DATABASE_URL_TEST/);
  });

  it('2. Refuses to run in test mode when DATABASE_URL_TEST points to the same database as DATABASE_URL', () => {
    expect(() =>
      resolveDatabaseUrl({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/smartbite',
        DATABASE_URL_TEST: 'postgresql://postgres:secret@localhost:5432/smartbite',
      })
    ).toThrow(/same database/);

    // Equivalent host/default-port forms must also be rejected
    expect(() =>
      resolveDatabaseUrl({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/smartbite',
        DATABASE_URL_TEST: 'postgresql://postgres:secret@127.0.0.1/smartbite/',
      })
    ).toThrow(/same database/);
  });

  it('3. Uses separate DATABASE_URL_TEST (or isolated pgdata_test in PGlite mode)', () => {
    const resolvedPg = resolveDatabaseUrl({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/smartbite',
      DATABASE_URL_TEST: 'postgresql://postgres:secret@localhost:5432/smartbite_test',
    });
    expect(resolvedPg).toBe('postgresql://postgres:secret@localhost:5432/smartbite_test');

    const resolvedPglite = resolveDatabaseUrl({
      NODE_ENV: 'test',
      USE_PGLITE: 'true',
      DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/smartbite',
    });
    expect(resolvedPglite).toBe('');
  });

  it('4. Active test execution is isolated from the development database', async () => {
    if (process.env.USE_PGLITE === 'true') {
      expect(config.databaseUrl).toBe('');
      expect(config.pgliteDataDir).toBe('data/pgdata_test');
    } else {
      expect(config.databaseUrl).toBeTruthy();
      expect(config.databaseUrl).not.toBe(process.env.DATABASE_URL);
      const res = await query<{ current_database: string }>('SELECT current_database()');
      expect(res.rows[0].current_database).toBe('smartbite_test');
    }
  });
});
