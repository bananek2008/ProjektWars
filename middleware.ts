import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

// ProjektWars is an API backend only. No browser-facing website is published.
export function middleware(_request: NextRequest) {
  return NextResponse.json({ error: 'Not found' }, { status: 404, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

export const config = { matcher: ['/((?!api/|_next/|favicon.ico).*)'] };
