import fs from 'fs';
import path from 'path';
import { query } from './index.js';

export async function runMigrations() {
  console.log('Running database migrations...');
  const schemaPath = path.resolve(process.cwd(), 'src', 'db', 'schema.sql');
  const sql = fs.readFileSync(schemaPath, 'utf-8');

  // Execute migration statements
  // Split statements by semicolon where appropriate or run in batch
  const statements = sql
    .split(';')
    .map(s => s.trim())
    .filter(s => s.length > 0);

  for (const statement of statements) {
    try {
      await query(statement);
    } catch (err: any) {
      console.error('Error running statement:', statement.slice(0, 50), err.message);
      throw err;
    }
  }

  console.log('Database migrations completed successfully.');
}

if (process.argv[1]?.endsWith('migrate.ts') || process.argv[1]?.endsWith('migrate.js')) {
  runMigrations()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
