# ProjektWars — natywna aplikacja komunikacji miejskiej Warszawy

ProjektWars jest samodzielną aplikacją Android Expo / React Native. Repozytorium nie zawiera publicznej strony internetowej ani aplikacji WebView.

## Aplikacja

- Mapa Warszawy z odświeżanymi pozycjami autobusów i tramwajów.
- Wyszukiwanie przystanków, linie, odjazdy i komunikaty o utrudnieniach.
- Ulubione przystanki zapisane na koncie i synchronizowane z bazą.
- Konto e-mail/hasło i panel administracyjny dostępny wyłącznie dla administratora.
- Interfejs zaprojektowany pod telefon, z obsługą bezpiecznych obszarów ekranu.
- MapLibre Native i OpenFreeMap; bez WebView i bez klucza Google Maps.

## Dane transportowe i atrybucja

- Pozycje pojazdów: GTFS-Realtime z feedu Warszawy publikowanego przez Mikołaja Kuranowskiego (https://mkuran.pl/gtfs/warsaw/vehicles.pb). Dane lokalizacyjne pochodzą z Miasta Stołecznego Warszawy i są aktualizowane w źródle mniej więcej co 10 sekund.
- Rozkłady i przystanki: GTFS Warszawskiego Transportu Publicznego (https://mkuran.pl/gtfs/warsaw.zip).
- Alerty: GTFS-Realtime Alerts (https://mkuran.pl/gtfs/warsaw/alerts.pb).
- Aplikacja pokazuje atrybucję: Miasto Stołeczne Warszawa, Mikołaj Kuranowski oraz © OpenStreetMap contributors wraz z linkami do źródeł/licencji.
- Feed może czasem nie zawierać pozycji albo mieć niezgodne identyfikatory tripów. Aplikacja pokazuje czas ostatniej aktualizacji i stan źródła, zamiast udawać aktualne dane.

## Architektura

- native-app/ — natywna aplikacja Android.
- app/api/ — backend JSON/API.
- lib/ — Neon PostgreSQL i Better Auth.
- Neon PostgreSQL jest źródłem kont, zapisanych przystanków i danych GTFS.
- Vercel uruchamia endpointy API; ścieżki stron WWW są zwracane jako 404.

## Zmienne środowiskowe

Vercel: DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, ADMIN_EMAIL, ANDROID_SIGNING_KEYSTORE_B64, ANDROID_SIGNING_STORE_PASSWORD, ANDROID_SIGNING_KEY_ALIAS, ANDROID_SIGNING_KEY_PASSWORD.
Repozytorium nie przechowuje haseł ani klucza do podpisywania APK. Workflow pobiera materiał do podpisu z chronionego endpointu Vercel przez GitHub OIDC.

## Budowanie APK

GitHub Actions → ProjektWars Android APK. Po poprawnym zakończeniu workflow publikuje podpisany plik ProjektWars.apk w GitHub Releases.

## Walidacja

Workflow walidacji wykonuje typecheck Expo, eksportuje bundle Android oraz sprawdza projekt backendu.
