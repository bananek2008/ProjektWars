import { NextResponse } from 'next/server';
import { ensureTransitSchema, pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await ensureTransitSchema();
    const url = new URL(request.url);
    const stopId = url.searchParams.get('stop_id');
    if (!stopId) return NextResponse.json({ ok: false, error: 'Brakuje stop_id.' }, { status: 400 });
    const now = new Date();
    const localDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Warsaw', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now).replaceAll('-', '');
    const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Warsaw', weekday: 'long' }).format(now).toLowerCase();
    const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    const result = await pool.query(`WITH regular AS (
        SELECT service_id FROM gtfs_calendar WHERE start_date <= $1 AND end_date >= $1 AND ${weekday} = 1
      ), added AS (SELECT service_id FROM gtfs_calendar_dates WHERE date = $1 AND exception_type = 1),
      removed AS (SELECT service_id FROM gtfs_calendar_dates WHERE date = $1 AND exception_type = 2),
      active AS ((SELECT service_id FROM regular UNION SELECT service_id FROM added) EXCEPT SELECT service_id FROM removed)
      SELECT st.trip_id, st.arrival_time, st.departure_time, st.stop_sequence,
        r.route_short_name AS line, r.route_long_name AS route_name, r.route_type,
        r.route_color, t.trip_headsign
      FROM gtfs_stop_times st JOIN gtfs_trips t ON t.trip_id = st.trip_id
      JOIN gtfs_routes r ON r.route_id = t.route_id JOIN active a ON a.service_id = t.service_id
      WHERE st.stop_id = $2 AND COALESCE(st.departure_time, st.arrival_time) >= $3
      ORDER BY COALESCE(st.departure_time, st.arrival_time) ASC LIMIT 40`, [localDate, stopId, localTime]);
    return NextResponse.json({ ok: true, stopId, date: localDate, localTime, departures: result.rows });
  } catch (error) {
    console.error('Departure query failed:', error);
    return NextResponse.json({ ok: false, error: 'Nie udało się pobrać odjazdów dla tego przystanku.' }, { status: 503 });
  }
}
