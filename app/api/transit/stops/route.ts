import { NextResponse } from 'next/server';
import { ensureTransitSchema, pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await ensureTransitSchema();
    const url = new URL(request.url);
    const q = (url.searchParams.get('q') ?? '').trim().slice(0, 100);
    const lat = Number(url.searchParams.get('lat'));
    const lon = Number(url.searchParams.get('lon'));
    const hasCoords = Number.isFinite(lat) && Number.isFinite(lon) && url.searchParams.has('lat') && url.searchParams.has('lon');
    const limit = Math.min(50, Math.max(1, Number(url.searchParams.get('limit') ?? 25) || 25));
    if (q.length < 2 && !hasCoords) return NextResponse.json({ ok: true, stops: [], hint: 'Wpisz przynajmniej 2 znaki nazwy przystanku.' });
    let result;
    if (hasCoords) {
      result = await pool.query(`SELECT stop_id, stop_code, stop_name, stop_lat, stop_lon,
        (6371 * acos(LEAST(1, GREATEST(-1, sin(radians($1))*sin(radians(stop_lat)) + cos(radians($1))*cos(radians(stop_lat))*cos(radians(stop_lon-$2)))))) AS distance_km
        FROM gtfs_stops ORDER BY distance_km ASC LIMIT $3`, [lat, lon, limit]);
    } else {
      result = await pool.query(`SELECT stop_id, stop_code, stop_name, stop_lat, stop_lon, NULL::float AS distance_km
        FROM gtfs_stops WHERE stop_name ILIKE $1 OR stop_code ILIKE $1
        ORDER BY CASE WHEN lower(stop_name) = lower($2) THEN 0 WHEN lower(stop_name) LIKE lower($3) THEN 1 ELSE 2 END, stop_name LIMIT $4`, [`%${q}%`, q, `${q}%`, limit]);
    }
    return NextResponse.json({ ok: true, stops: result.rows, count: result.rowCount ?? 0 });
  } catch (error) {
    console.error('Stop search failed:', error);
    return NextResponse.json({ ok: false, error: 'Baza przystanków nie jest jeszcze gotowa. Uruchom synchronizację GTFS.' }, { status: 503 });
  }
}
