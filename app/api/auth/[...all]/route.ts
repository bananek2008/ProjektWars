import { auth, ensureAuthSchema } from '@/lib/auth';
import { toNextJsHandler } from 'better-auth/next-js';

export const runtime = 'nodejs';
const handlers = toNextJsHandler(auth);

async function run(handler: (request: Request) => Promise<Response>, request: Request) {
  try {
    await ensureAuthSchema();
    return await handler(request);
  } catch (error) {
    console.error('ProjektWars auth error:', error);
    return Response.json({ error: 'Usługa kont jest chwilowo niedostępna.' }, { status: 503 });
  }
}

export const GET = (request: Request) => run(handlers.GET, request);
export const POST = (request: Request) => run(handlers.POST, request);
