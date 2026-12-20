import { createPublicKey, randomBytes, verify as verifySignature } from 'node:crypto';
import forge from 'node-forge';
import { pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const AUDIENCE = 'https://projekt-wars-api.vercel.app/api/internal/android-signing';
const EXPECTED_REPOSITORY = 'bananek2008/ProjektWars';
const EXPECTED_REPOSITORY_ID = '1504867660';
const EXPECTED_WORKFLOW = 'bananek2008/ProjektWars/.github/workflows/build-android.yml@refs/heads/main';

type Claims = { iss?: string; aud?: string | string[]; exp?: number; nbf?: number; repository?: string; repository_id?: string; ref?: string; ref_type?: string; workflow_ref?: string; event_name?: string };
type Jwk = JsonWebKey & { kid?: string; use?: string };
function decode<T>(part: string): T { return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as T; }

async function verifyWorkflowToken(token: string) {
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  const header = decode<{ alg?: string; kid?: string }>(parts[0]);
  const claims = decode<Claims>(parts[1]);
  const now = Math.floor(Date.now() / 1000);
  const audience = Array.isArray(claims.aud) ? claims.aud.includes(AUDIENCE) : claims.aud === AUDIENCE;
  if (header.alg !== 'RS256' || !header.kid || claims.iss !== 'https://token.actions.githubusercontent.com' ||
      !audience || typeof claims.exp !== 'number' || claims.exp <= now ||
      typeof claims.nbf !== 'number' || claims.nbf > now + 30 ||
      claims.repository !== EXPECTED_REPOSITORY || String(claims.repository_id) !== EXPECTED_REPOSITORY_ID ||
      claims.ref !== 'refs/heads/main' || claims.ref_type !== 'branch' ||
      claims.workflow_ref !== EXPECTED_WORKFLOW || !['push', 'workflow_dispatch'].includes(claims.event_name ?? '')) return false;
  const response = await fetch('https://token.actions.githubusercontent.com/.well-known/jwks', { cache: 'no-store' });
  if (!response.ok) return false;
  const jwks = await response.json() as { keys?: Jwk[] };
  const jwk = jwks.keys?.find((key) => key.kid === header.kid && key.use === 'sig');
  if (!jwk) return false;
  return verifySignature('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]),
    createPublicKey({ key: jwk as never, format: 'jwk' }), Buffer.from(parts[2], 'base64url'));
}

function createSigningMaterial() {
  const keyPair = forge.pki.rsa.generateKeyPair({ bits: 2048, e: 0x10001 });
  const certificate = forge.pki.createCertificate();
  certificate.publicKey = keyPair.publicKey;
  certificate.serialNumber = randomBytes(16).toString('hex');
  certificate.validity.notBefore = new Date(Date.now() - 60_000);
  certificate.validity.notAfter = new Date(Date.now() + 20 * 365 * 24 * 60 * 60 * 1000);
  const identity = [{ name: 'commonName', value: 'ProjektWars Android' }, { name: 'organizationName', value: 'ProjektWars' }, { name: 'countryName', value: 'PL' }];
  certificate.setSubject(identity);
  certificate.setIssuer(identity);
  certificate.sign(keyPair.privateKey, forge.md.sha256.create());
  const password = randomBytes(32).toString('base64url');
  const p12 = forge.pkcs12.toPkcs12Asn1(keyPair.privateKey, certificate, password, { algorithm: '3des', friendlyName: 'projektwars' });
  const keystoreBase64 = forge.util.encode64(forge.asn1.toDer(p12).getBytes());
  return { keystoreBase64, storePassword: password, keyPassword: password, keyAlias: 'projektwars', storeType: 'PKCS12' };
}

async function getOrCreateSigningMaterial() {
  await pool.query("CREATE TABLE IF NOT EXISTS android_signing_material (id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1), keystore_base64 text NOT NULL, store_password text NOT NULL, key_password text NOT NULL, key_alias text NOT NULL, store_type text NOT NULL DEFAULT 'PKCS12', created_at timestamptz NOT NULL DEFAULT now())");
  const existing = await pool.query('SELECT keystore_base64, store_password, key_password, key_alias, store_type FROM android_signing_material WHERE id = 1');
  if (existing.rowCount) return {
    keystoreBase64: existing.rows[0].keystore_base64,
    storePassword: existing.rows[0].store_password,
    keyPassword: existing.rows[0].key_password,
    keyAlias: existing.rows[0].key_alias,
    storeType: existing.rows[0].store_type,
  };
  const created = createSigningMaterial();
  await pool.query('INSERT INTO android_signing_material(id,keystore_base64,store_password,key_password,key_alias,store_type) VALUES(1,$1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING',
    [created.keystoreBase64, created.storePassword, created.keyPassword, created.keyAlias, created.storeType]);
  const stored = await pool.query('SELECT keystore_base64, store_password, key_password, key_alias, store_type FROM android_signing_material WHERE id = 1');
  const row = stored.rows[0];
  return { keystoreBase64: row.keystore_base64, storePassword: row.store_password, keyPassword: row.key_password, keyAlias: row.key_alias, storeType: row.store_type };
}

export async function POST(request: Request) {
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  try {
    if (!token || !(await verifyWorkflowToken(token))) {
      return Response.json({ error: 'Unauthorized Android workflow.' }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
    }
    const material = await getOrCreateSigningMaterial();
    return Response.json(material, { headers: { 'Cache-Control': 'no-store, private, max-age=0', Pragma: 'no-cache', 'X-Content-Type-Options': 'nosniff' } });
  } catch (error) {
    console.error('Android signing material request failed:', error);
    return Response.json({ error: 'Could not load Android signing material.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  }
}
