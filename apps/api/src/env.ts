import { z } from 'zod';

// All configuration comes from environment variables, checked once at start-up.
// Locally they live in apps/api/.env (git-ignored); see .env.example.
const schema = z.object({
  DATABASE_URL: z.string().default('file:local.db'),
  DATABASE_AUTH_TOKEN: z.string().optional(), // only for hosted Turso
  CLERK_SECRET_KEY: z.string().optional(), // required once auth is wired (Task 12)
  CLERK_PUBLISHABLE_KEY: z.string().optional(),
  WEB_ORIGIN: z.string().default('http://localhost:3100'),
  PORT: z.coerce.number().default(8787),
});

export const env = schema.parse(process.env);
