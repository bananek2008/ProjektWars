import { createPublicKey, verify as verifySignature } from 'node:crypto';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const AUDIENCE = 'https://projekt-wars-api.vercel.app/api/internal/gtfs-sync';
const EXPECTED_REPOSITORY = 'bananek2008/ProjektWars';
const EXPECTED_REPOSITORY_ID = '1504867660';
const EXPECTED_WORKFLOW = 'bananek2008/ProjektWars/.github/workflows/sync-gtfs.yml@refs/heads/main';

type Claims = { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; repository?: string; repository_id?: string; ref?: string; ref_type?: string; workflow_ref?: string; event_name?: string };
type Jwk = JsonWebKey & { kid?: string; use?: string };
function decode<T>(part: string): T { return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T; }
async function validToken(token: string) {
  const parts = token.split('.'); if (parts.length !== 3) return false;
  const header = decode<{ alg?: string; kid?: string }>(parts[0]); const claims = decode<Claims>(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  const audience = Array.isArray(claims.aud) ? claims.aud.includes(AUDIENCE) : claims.aud === AUDIENCE;
  if (header.alg !== 'RS256' || !header.kid || claims.iss !== 'https://token.actions.githubusercontent.com' || !audience || !claims.exp || claims.exp <= now || !claims.nbf || claims.nbf > now + 30 || claims.repository !== EXPECTED_REPOSITORY || String(claims.repository_id) !== EXPECTED_REPOSITORY_ID || claims.ref !== 'refs/heads/main' || claims.ref_type !== 'branch' || claims.workflow_ref !== EXPECTED_WORKFLOW || !['push','workflow_dispatch','schedule'].includes(claims.event_name ?? '')) return false;
  const response = await fetch('https://token.actions.githubusercontent.com/.well-known/jwks', { cache: 'no-store' });
  if (!response.ok) return false;
  const jwks = await response.json() as { keys?: Jwk[] }; const jwk = jwks.keys?.find((key) => key.kid === header.kid && key.use === 'sig'); if (!jwk) return false;
  return verifySignature('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), createPublicKey({ key: jwk as never, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
}

export async function POST(request: Request) {
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  try {
    if (!token || !(await validToken(token))) return Response.json({ error: 'Unauthorized workflow.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) return Response.json({ error: 'Database is not configured.' }, { status: 503 });
    return Response.json({ databaseUrl }, { headers: { 'Cache-Control': 'no-store, private, max-age=0', Pragma: 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) {
    console.error('GTFS workflow authorization failed:', error);
    return Response.json({ error: 'Could not authorize GTFS workflow.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
