import { NextResponse } from 'next/server';
import { ensureTransitSchema, pool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const FEED_URL = 'https://mkuran.pl/gtfs/warsaw/positions.json';

type SourceVehicle = { id?: string; timestamp?: string; lat?: number; lon?: number; side_number?: string; trip_id?: string; bearing?: number };
type RouteMetadata = { line: string; routeType: number };
function routeFromTrip(tripId?: string, id?: string) {
  const match = tripId?.match(/^\d{4}-\d{2}-\d{2}:([^:]+):/);
  return match?.[1] ?? id?.split('/')[1] ?? '—';
}
function modeForLine(line: string, routeType?: number): 'tram' | 'bus' | 'unknown' {
  if (routeType === 0) return 'tram';
  if (routeType === 3) return 'bus';
  const normalized = line.toUpperCase();
  if (/^(?:[1-9]|[1-9]\d)$/.test(normalized)) return 'tram';
  if (/^(?:\d{3}|N\w+|L\d+|E-\d+)$/.test(normalized)) return 'bus';
  return 'unknown';
}

export async function GET() {
  try {
    const response = await fetch(FEED_URL, { cache: 'no-store', headers: { 'user-agent': 'ProjektWars/1.0 (+https://github.com/bananek2008/ProjektWars)' }, signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error('Feed HTTP ' + response.status);
    const payload = await response.json() as { time?: string; positions?: SourceVehicle[] };
    const sourcePositions = (payload.positions ?? []).filter((v) =>
      Number.isFinite(v.lat) && Number.isFinite(v.lon) &&
      Math.abs(v.lat ?? 0) <= 90 && Math.abs(v.lon ?? 0) <= 180
    );

    const tripIds = [...new Set(sourcePositions.map((v) => v.trip_id).filter((value): value is string => !!value))];
    const metadata = new Map<string, RouteMetadata>();
    if (tripIds.length) {
      try {
        await ensureTransitSchema();
        const result = await pool.query(
          'SELECT t.trip_id, r.route_short_name, r.route_type FROM gtfs_trips t JOIN gtfs_routes r ON r.route_id = t.route_id WHERE t.trip_id = ANY($1::text[])',
          [tripIds],
        );
        for (const row of result.rows) {
          metadata.set(row.trip_id, { line: row.route_short_name || '—', routeType: Number(row.route_type) });
        }
      } catch (error) {
        console.warn('Static route metadata is not ready yet:', error);
      }
    }

    const vehicles = sourcePositions.map((v) => {
      const match = v.trip_id ? metadata.get(v.trip_id) : undefined;
      const line = match?.line ?? routeFromTrip(v.trip_id, v.id);
      return {
        id: v.id ?? (line + '-' + (v.side_number ?? '')),
        line,
        mode: modeForLine(line, match?.routeType),
        sideNumber: v.side_number ?? null,
        latitude: Number(v.lat),
        longitude: Number(v.lon),
        bearing: v.bearing ?? null,
        timestamp: v.timestamp ?? payload.time ?? null,
        tripId: v.trip_id ?? null,
      };
    });

    return NextResponse.json({
      ok: true,
      source: 'Miasto Stołeczne Warszawa / GTFS-RT',
      sourceUrl: 'https://api.um.warszawa.pl',
      attribution: 'Dane lokalizacyjne: Miasto Stołeczne Warszawa; przetworzenie GTFS: Mikołaj Kuranowski.',
      updatedAt: payload.time ?? null,
      fetchedAt: new Date().toISOString(),
      count: vehicles.length,
      vehicles,
    });
  } catch (error) {
    console.error('Vehicle feed unavailable:', error);
    return NextResponse.json({ ok: false, error: 'Nie udało się pobrać aktualnych pozycji pojazdów.', fetchedAt: new Date().toISOString(), vehicles: [] }, { status: 503 });
  }
}
