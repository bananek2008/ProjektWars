import { NextResponse } from 'next/server';
import { pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await pool.query('SELECT 1');
    return NextResponse.json({ ok: true, service: 'projektwars-api', database: 'connected', now: new Date().toISOString() });
  } catch {
    return NextResponse.json({ ok: false, service: 'projektwars-api', database: 'unavailable' }, { status: 503 });
  }
}
