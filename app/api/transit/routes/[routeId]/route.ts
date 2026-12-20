import { NextResponse } from 'next/server';
import { ensureTransitSchema, pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, context: { params: Promise<{ routeId: string }> }) {
  try {
    await ensureTransitSchema();
    const { routeId } = await context.params;
    const route = await pool.query(
      'SELECT route_id, route_short_name, route_long_name, route_type, route_color, route_text_color FROM gtfs_routes WHERE route_id = $1 LIMIT 1',
      [routeId],
    );
    if (!route.rowCount) return NextResponse.json({ ok: false, error: 'Nie znaleziono takiej linii.' }, { status: 404 });

    const directions = await pool.query(
      "WITH representatives AS (\n" +
      "  SELECT DISTINCT ON (COALESCE(t.direction_id, 0), COALESCE(t.trip_headsign, ''))\n" +
      "    t.trip_id, COALESCE(t.direction_id, 0) AS direction_id, COALESCE(t.trip_headsign, '') AS headsign\n" +
      "  FROM gtfs_trips t WHERE t.route_id = $1\n" +
      "  ORDER BY COALESCE(t.direction_id, 0), COALESCE(t.trip_headsign, ''), t.trip_id\n" +
      ")\n" +
      "SELECT rep.direction_id, rep.headsign,\n" +
      "  json_agg(json_build_object('stop_id', s.stop_id, 'stop_code', s.stop_code, 'stop_name', s.stop_name, 'stop_lat', s.stop_lat, 'stop_lon', s.stop_lon) ORDER BY st.stop_sequence) AS stops\n" +
      "FROM representatives rep JOIN gtfs_stop_times st ON st.trip_id = rep.trip_id JOIN gtfs_stops s ON s.stop_id = st.stop_id\n" +
      "GROUP BY rep.direction_id, rep.headsign ORDER BY rep.direction_id, rep.headsign LIMIT 16",
      [routeId],
    );

    return NextResponse.json({
      ok: true,
      route: route.rows[0],
      directions: directions.rows.map((row) => ({ directionId: row.direction_id, headsign: row.headsign || null, stops: row.stops || [] })),
    });
  } catch (error) {
    console.error('Route details failed:', error);
    return NextResponse.json({ ok: false, error: 'Nie udało się pobrać przebiegu linii.' }, { status: 503 });
  }
}
