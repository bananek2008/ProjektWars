import { NextResponse } from 'next/server';
import { auth, ensureAuthSchema } from '@/lib/auth';
import { ensureTransitSchema, pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function getUser(request: Request) {
  await ensureAuthSchema();
  const session = await auth.api.getSession({ headers: request.headers });
  return session?.user ?? null;
}

export async function GET(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return NextResponse.json({ error: 'Zaloguj się, aby zobaczyć ulubione przystanki.' }, { status: 401 });
    await ensureTransitSchema();
    const result = await pool.query(`SELECT f.stop_id, s.stop_name, s.stop_lat, s.stop_lon, f.created_at
      FROM user_favorites f LEFT JOIN gtfs_stops s ON s.stop_id = f.stop_id
      WHERE f.user_id = $1 ORDER BY f.created_at DESC`, [user.id]);
    return NextResponse.json({ ok: true, favorites: result.rows });
  } catch {
    return NextResponse.json({ error: 'Nie udało się pobrać ulubionych.' }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return NextResponse.json({ error: 'Zaloguj się, aby zapisać przystanek.' }, { status: 401 });
    const body = await request.json() as { stopId?: string };
    const stopId = (body.stopId ?? '').trim().slice(0, 100);
    if (!stopId) return NextResponse.json({ error: 'Brakuje identyfikatora przystanku.' }, { status: 400 });
    await ensureTransitSchema();
    await pool.query('INSERT INTO user_favorites(user_id, stop_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [user.id, stopId]);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Nie udało się zapisać przystanku.' }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getUser(request);
    if (!user) return NextResponse.json({ error: 'Zaloguj się, aby usunąć ulubiony przystanek.' }, { status: 401 });
    const stopId = new URL(request.url).searchParams.get('stop_id') ?? '';
    await ensureTransitSchema();
    await pool.query('DELETE FROM user_favorites WHERE user_id = $1 AND stop_id = $2', [user.id, stopId]);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'Nie udało się usunąć przystanku.' }, { status: 503 });
  }
}
