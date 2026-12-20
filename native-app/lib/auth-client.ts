import { createAuthClient } from 'better-auth/react';
import { expoClient } from '@better-auth/expo/client';
import * as SecureStore from 'expo-secure-store';

export const authClient = createAuthClient({
  baseURL: 'https://projekt-wars-api.vercel.app',
  plugins: [expoClient({ scheme: 'projektwars', storagePrefix: 'projektwars', storage: SecureStore })],
});
