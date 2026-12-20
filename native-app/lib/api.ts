const API_BASE = 'https://projekt-wars-api.vercel.app';

export async function apiFetch(path: string, init: RequestInit = {}) {
  const response = await fetch(API_BASE + path, {
    ...init,
    credentials: 'include',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error || 'Błąd połączenia z serwerem (' + response.status + ').');
  return data;
}
