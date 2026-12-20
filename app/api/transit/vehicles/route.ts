import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const FEED_URL = 'https://mkuran.pl/gtfs/warsaw/positions.json';

type SourceVehicle = { id?: string; timestamp?: string; lat?: number; lon?: number; side_number?: string; trip_id?: string; bearing?: number };
function routeFromTrip(tripId?: string, id?: string) {
  const match = tripId?.match(/^\d{4}-\d{2}-\d{2}:([^:]+):/);
  return match?.[1] ?? id?.split('/')[1] ?? '—';
}
function modeForLine(line: string): 'tram' | 'bus' | 'unknown' {
  const normalized = line.toUpperCase();
  if (/^(?:[1-9]|[1-4]\d)$/.test(normalized)) return 'tram';
  if (/^(?:[5-9]\d|\d{3}|N\w+|L\d+|E-\d+)$/.test(normalized)) return 'bus';
  return 'unknown';
}

export async function GET() {
  try {
    const response = await fetch(FEED_URL, { cache: 'no-store', headers: { 'user-agent': 'ProjektWars/1.0 (+https://github.com/bananek2008/ProjektWars)' }, signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Feed HTTP ${response.status}`);
    const payload = await response.json() as { time?: string; positions?: SourceVehicle[] };
    const vehicles = (payload.positions ?? []).filter((v) => Number.isFinite(v.lat) && Number.isFinite(v.lon) && Math.abs(v.lat ?? 0) <= 90 && Math.abs(v.lon ?? 0) <= 180).map((v) => {
      const line = routeFromTrip(v.trip_id, v.id);
      return { id: v.id ?? `${line}-${v.side_number ?? ''}`, line, mode: modeForLine(line), sideNumber: v.side_number ?? null, latitude: v.lat, longitude: v.lon, bearing: v.bearing ?? null, timestamp: v.timestamp ?? payload.time ?? null, tripId: v.trip_id ?? null };
    });
    return NextResponse.json({ ok: true, source: 'Miasto Stołeczne Warszawa / GTFS-RT', sourceUrl: 'https://api.um.warszawa.pl', attribution: 'Dane lokalizacyjne: Miasto Stołeczne Warszawa; przetworzenie GTFS: Mikołaj Kuranowski.', updatedAt: payload.time ?? null, fetchedAt: new Date().toISOString(), count: vehicles.length, vehicles });
  } catch (error) {
    console.error('Vehicle feed unavailable:', error);
    return NextResponse.json({ ok: false, error: 'Nie udało się pobrać aktualnych pozycji pojazdów.', fetchedAt: new Date().toISOString(), vehicles: [] }, { status: 503 });
  }
}
