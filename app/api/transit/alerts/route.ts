import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const response = await fetch('https://mkuran.pl/gtfs/warsaw/alerts.json', { cache: 'no-store', signal: AbortSignal.timeout(12_000) });
    if (!response.ok) throw new Error(`Alerts feed HTTP ${response.status}`);
    const payload = await response.json() as { time?: string; alerts?: Array<{ id?: string; routes?: string[]; effect?: string; title?: string; body?: string; link?: string }> };
    const alerts = (payload.alerts ?? []).map((a) => ({ id: a.id ?? crypto.randomUUID(), lines: a.routes ?? [], effect: a.effect ?? 'UNKNOWN', title: a.title ?? 'Komunikat przewoźnika', description: a.body ?? '', url: a.link ?? null }));
    return NextResponse.json({ ok: true, updatedAt: payload.time ?? null, count: alerts.length, alerts, attribution: 'Warszawski Transport Publiczny / Miasto Stołeczne Warszawa; feed GTFS przygotowany przez Mikołaja Kuranowskiego.' });
  } catch (error) {
    console.error('Alerts feed unavailable:', error);
    return NextResponse.json({ ok: false, error: 'Nie udało się pobrać komunikatów.', alerts: [] }, { status: 503 });
  }
}
