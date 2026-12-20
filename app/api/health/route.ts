import { NextResponse } from 'next/server';
import { pool, ensureTransitSchema } from '@/lib/db';
import { ensureAuthSchema } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureAuthSchema();
    await ensureTransitSchema();
    await pool.query('SELECT 1');
    const result = await pool.query('SELECT (SELECT count(*) FROM gtfs_stops)::int AS stops, (SELECT count(*) FROM gtfs_routes)::int AS routes, (SELECT count(*) FROM gtfs_stop_times)::int AS stop_times');
    return NextResponse.json({ ok: true, service: 'projektwars-api', database: 'connected', gtfs: result.rows[0], now: new Date().toISOString() });
  } catch (error) {
    console.error('Health check failed:', error);
    return NextResponse.json({ ok: false, service: 'projektwars-api', database: 'unavailable' }, { status: 503 });
  }
}
