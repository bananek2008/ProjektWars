# ProjektWars Android

Native Expo / React Native application. It contains no website and no WebView.

## Screens

- Live vehicle map for Warsaw buses and trams.
- Stop search and timetable departures from the imported GTFS feed.
- Current transport alerts.
- Email/password account and server-synchronized saved stops.
- Server-verified administrator status.

## Map and data

MapLibre Native with the OpenFreeMap Liberty style. Live bus/tram positions and alerts are fetched from the Warsaw GTFS-Realtime feed. Static GTFS data is synchronized into Neon by the repository's scheduled GitHub Actions workflow.

## Build

Run `npm install`, `npm run prepare:assets`, `npx expo prebuild --platform android --non-interactive --clean`, then build with Gradle. The GitHub Actions workflow publishes the APK.
