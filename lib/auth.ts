import { betterAuth } from 'better-auth';
import { admin } from 'better-auth/plugins';
import { expo } from '@better-auth/expo';
import { Pool } from 'pg';

const url = process.env.DATABASE_URL;
const pool = new Pool({
  connectionString: url || 'postgres://placeholder:placeholder@localhost:5432/placeholder',
  ssl: url ? { rejectUnauthorized: false } : undefined,
  max: 5,
});

let ready: Promise<void> | undefined;
export async function ensureAuthSchema() {
  if (!url) throw new Error('DATABASE_URL is not configured.');
  ready ??= (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS "user" (
      id text PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
      "emailVerified" boolean NOT NULL DEFAULT false, image text,
      "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL DEFAULT now(),
      role text DEFAULT 'user', banned boolean DEFAULT false, "banReason" text, "banExpires" timestamptz
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS "session" (
      id text PRIMARY KEY, "expiresAt" timestamptz NOT NULL, token text NOT NULL UNIQUE,
      "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL,
      "ipAddress" text, "userAgent" text, "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      "impersonatedBy" text
    )`);
    await pool.query('CREATE INDEX IF NOT EXISTS session_user_idx ON "session"("userId")');
    await pool.query(`CREATE TABLE IF NOT EXISTS "account" (
      id text PRIMARY KEY, "accountId" text NOT NULL, "providerId" text NOT NULL,
      "userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
      "accessToken" text, "refreshToken" text, "idToken" text,
      "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz,
      scope text, password text, "createdAt" timestamptz NOT NULL DEFAULT now(), "updatedAt" timestamptz NOT NULL
    )`);
    await pool.query('CREATE INDEX IF NOT EXISTS account_user_idx ON "account"("userId")');
    await pool.query(`CREATE TABLE IF NOT EXISTS "verification" (
      id text PRIMARY KEY, identifier text NOT NULL, value text NOT NULL,
      "expiresAt" timestamptz NOT NULL, "createdAt" timestamptz DEFAULT now(), "updatedAt" timestamptz DEFAULT now()
    )`);
    await pool.query('CREATE INDEX IF NOT EXISTS verification_identifier_idx ON "verification"(identifier)');
  })().catch((error) => { ready = undefined; throw error; });
  return ready;
}

const adminEmail = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
export const auth = betterAuth({
  appName: 'ProjektWars',
  baseURL: process.env.BETTER_AUTH_URL || 'https://projekt-wars-api.vercel.app',
  secret: process.env.BETTER_AUTH_SECRET,
  database: pool,
  emailAndPassword: { enabled: true, minPasswordLength: 8, maxPasswordLength: 128 },
  databaseHooks: {
    user: { create: { before: async (user) => ({ data: { ...user, role: adminEmail && user.email.toLowerCase() === adminEmail ? 'admin' : 'user' } }) } },
  },
  plugins: [admin(), expo()],
  trustedOrigins: ['projektwars://', 'projektwars://*', 'exp://', 'exp://*'],
  session: { cookieCache: { enabled: true, maxAge: 5 * 60 } },
});
