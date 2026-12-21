import { defineConfig } from 'drizzle-kit';

// drizzle-kit reads this for: generate (schema.ts → SQL files) and studio (browse data).
export default defineConfig({
  dialect: 'turso',
  schema: './src/db/schema.ts',
  out: './drizzle',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? 'file:local.db',
    authToken: process.env.DATABASE_AUTH_TOKEN,
  },
});
