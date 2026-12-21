import { authClient } from './auth-client';

const API_BASE = 'https://projekt-wars-api.vercel.app';

export async function apiFetch(path: string, init: RequestInit = {}) {
  // Native Expo stores Better Auth cookies in SecureStore. Custom API calls
  // must forward them explicitly; the auth client's own requests do this itself.
  const cookie = await authClient.getCookie();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };

  if (cookie) headers.Cookie = cookie;

  if (init.headers instanceof Headers) {
    init.headers.forEach((value, key) => { headers[key] = value; });
  } else if (Array.isArray(init.headers)) {
    for (const [key, value] of init.headers) headers[key] = value;
  } else if (init.headers) {
    Object.assign(headers, init.headers);
  }

  const response = await fetch(API_BASE + path, {
    ...init,
    credentials: 'omit',
    headers,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data?.error || 'Błąd połączenia z serwerem (' + response.status + ').');
  }
  return data;
}
