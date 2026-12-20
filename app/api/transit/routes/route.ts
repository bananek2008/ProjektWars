import { NextResponse } from 'next/server';
import { ensureTransitSchema, pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await ensureTransitSchema();
    const q = new URL(request.url).searchParams.get('q')?.trim() ?? '';
    const result = await pool.query(`SELECT route_id, route_short_name, route_long_name, route_type, route_color, route_text_color
      FROM gtfs_routes WHERE ($1 = '' OR route_short_name ILIKE $2 OR route_long_name ILIKE $2)
      ORDER BY route_type, route_short_name LIMIT 200`, [q, `%${q}%`]);
    return NextResponse.json({ ok: true, routes: result.rows });
  } catch {
    return NextResponse.json({ ok: false, error: 'Baza linii nie jest jeszcze gotowa.' }, { status: 503 });
  }
}
