import { createApp } from './app';
import { createDb } from './db/client';
import { migrateDb } from './db/migrate';
import { env } from './env';

// Server entry: open the database, apply any new migrations, start listening.
const db = createDb(env.DATABASE_URL, env.DATABASE_AUTH_TOKEN);
await migrateDb(db);
console.log(`The Rosta API on http://localhost:${env.PORT} (db: ${env.DATABASE_URL.split('?')[0]})`);

// Bun starts an HTTP server for any default export with { port, fetch }.
export default {
  port: env.PORT,
  fetch: createApp(db).fetch,
};
