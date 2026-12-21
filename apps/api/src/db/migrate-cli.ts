// bun run db:migrate — applies migrations to DATABASE_URL (local file by default).
import { env } from '../env';
import { createDb } from './client';
import { migrateDb } from './migrate';

await migrateDb(createDb(env.DATABASE_URL, env.DATABASE_AUTH_TOKEN));
console.log(`Migrations applied to ${env.DATABASE_URL}`);
