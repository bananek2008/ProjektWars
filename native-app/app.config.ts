import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'ProjektWars', slug: 'projektwars-mobile', version: '1.0.0',
  orientation: 'portrait', userInterfaceStyle: 'dark', scheme: 'projektwars',
  icon: './assets/icon.png',
  splash: { image: './assets/splash.png', resizeMode: 'contain', backgroundColor: '#07111F' },
  assetBundlePatterns: ['**/*'], newArchEnabled: true,
  plugins: [
    'expo-secure-store',
    '@maplibre/maplibre-react-native',
    ['expo-location', { locationWhenInUsePermission: 'ProjektWars wykorzystuje lokalizację, aby pokazać przystanki i wyśrodkować mapę.' }],
  ],
  android: { package: 'pl.projektwars.mobile', versionCode: Number(process.env.ANDROID_VERSION_CODE ?? 1), adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#07111F' }, permissions: ['ACCESS_COARSE_LOCATION', 'ACCESS_FINE_LOCATION'] },
  ios: { bundleIdentifier: 'pl.projektwars.mobile', supportsTablet: true },
  updates: { enabled: false }, runtimeVersion: '1.0.0',
};
export default config;
