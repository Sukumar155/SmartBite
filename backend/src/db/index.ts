import { Pool, PoolClient } from 'pg';
import { PGlite } from '@electric-sql/pglite';
import path from 'path';
import fs from 'fs';
import { config, normalizeDatabaseTarget } from '../config/env.js';

export interface DbClient {
  query<T = any>(sql: string, params?: any[]): Promise<{ rows: T[]; rowCount?: number }>;
}

let pool: Pool | null = null;
let pgliteInstance: PGlite | null = null;

export async function getDb(): Promise<DbClient> {
  if (config.databaseUrl) {
    if (
      config.nodeEnv === 'test' &&
      process.env.DATABASE_URL &&
      normalizeDatabaseTarget(config.databaseUrl) === normalizeDatabaseTarget(process.env.DATABASE_URL)
    ) {
      throw new Error(
        'Refusing to connect in test mode: database URL resolves to the development DATABASE_URL.'
      );
    }

    if (!pool) {
      pool = new Pool({
        connectionString: config.databaseUrl,
      });
      console.log('Connected to PostgreSQL database pool.');
    }
    return pool;
  }

  if (!pgliteInstance) {
    const dataDir = path.resolve(process.cwd(), config.pgliteDataDir);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    pgliteInstance = new PGlite(dataDir);
    console.log(`Initialized embedded PostgreSQL (PGlite) at ${dataDir}`);
  }

  return {
    query: async <T = any>(sql: string, params?: any[]) => {
      const res = await pgliteInstance!.query<T>(sql, params);
      return {
        rows: res.rows,
        rowCount: res.rows ? res.rows.length : 0,
      };
    },
  };
}

export async function query<T = any>(sql: string, params?: any[]): Promise<{ rows: T[]; rowCount?: number }> {
  const db = await getDb();
  return db.query<T>(sql, params);
}

export async function transaction<T>(callback: (client: DbClient) => Promise<T>): Promise<T> {
  const db = await getDb();
  if (config.databaseUrl && pool) {
    const client: PoolClient = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  } else {
    // PGlite transaction
    const pg = pgliteInstance!;
    await pg.query('BEGIN');
    try {
      const client: DbClient = {
        query: async <R = any>(sql: string, params?: any[]) => {
          const res = await pg.query<R>(sql, params);
          return { rows: res.rows, rowCount: res.rows ? res.rows.length : 0 };
        },
      };
      const result = await callback(client);
      await pg.query('COMMIT');
      return result;
    } catch (err) {
      await pg.query('ROLLBACK');
      throw err;
    }
  }
}
