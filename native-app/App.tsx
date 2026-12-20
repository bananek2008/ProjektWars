import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator, Alert, Keyboard, KeyboardAvoidingView, Platform, Pressable,
  RefreshControl, ScrollView, StatusBar, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Map as TransitMap, Camera, CircleLayer, ShapeSource } from '@maplibre/maplibre-react-native';
import * as Location from 'expo-location';
import {
  Activity, AlertTriangle, ArrowLeft, ArrowUpRight, Bus, CalendarClock, Check,
  ChevronDown, ChevronRight, Clock3, LocateFixed, LogIn, LogOut, MapPin,
  Navigation, Search, Star, TramFront, UserRound, X, RefreshCw, ShieldCheck,
} from 'lucide-react-native';
import { authClient } from './lib/auth-client';
import { apiFetch } from './lib/api';

type Tab = 'map' | 'stops' | 'lines' | 'alerts' | 'account';
type Vehicle = {
  id: string; line: string; mode: 'tram' | 'bus' | 'unknown'; sideNumber?: string | null;
  latitude: number; longitude: number; bearing?: number | null; timestamp?: string | null;
  tripId?: string | null;
};
type Stop = { stop_id: string; stop_code?: string | null; stop_name: string; stop_lat: number; stop_lon: number; distance_km?: number | null };
type AlertItem = { id: string; lines: string[]; effect: string; title: string; description: string; url?: string | null };
type Departure = { trip_id: string; departure_time: string; line: string; route_name?: string; trip_headsign?: string; route_type: number; route_color?: string };
type RouteItem = { route_id: string; route_short_name: string; route_long_name?: string; route_type: number; route_color?: string; route_text_color?: string };
type RouteDirection = { directionId: number; headsign?: string | null; stops: Stop[] };

const COLORS = {
  bg: '#07111F', panel: '#101D2D', panel2: '#142338', line: '#21344B',
  text: '#F3F7FC', muted: '#8EA2B9', blue: '#4C9AFF', cyan: '#41D6C3',
  orange: '#FFB547', red: '#FF6B78', green: '#51D69A',
};
const MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';
const WARSAW_CENTER: [number, number] = [21.0122, 52.2297];

function formatTime(value?: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(date);
}
function minsUntil(value: string) {
  const parts = value.split(':').map(Number);
  if (parts.length < 2 || parts.some(Number.isNaN)) return value;
  const now = new Date();
  const current = new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/Warsaw', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':').map(Number);
  let minutes = (parts[0] * 60 + parts[1]) - (current[0] * 60 + current[1]);
  if (minutes < -60) minutes += 24 * 60;
  return minutes <= 0 ? 'teraz' : 'za ' + minutes + ' min';
}
function VehicleDot({ mode }: { mode: string }) {
  const color = mode === 'tram' ? COLORS.orange : COLORS.blue;
  return <View style={[styles.vehicleDot, { backgroundColor: color }]} />;
}
function SectionTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={styles.sectionHeading}><Text style={styles.sectionTitle}>{title}</Text>{subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}</View>;
}
function EmptyState({ icon, title, detail }: { icon: React.ReactNode; title: string; detail: string }) {
  return <View style={styles.emptyState}>{icon}<Text style={styles.emptyTitle}>{title}</Text><Text style={styles.emptyText}>{detail}</Text></View>;
}

export default function App() {
  const { data: session, isPending: sessionPending } = authClient.useSession();
  const user = session?.user as (typeof session extends { user: infer U } ? U & { role?: string } : never) | undefined;
  const [tab, setTab] = useState<Tab>('map');
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [feedUpdated, setFeedUpdated] = useState<string | null>(null);
  const [feedFetched, setFeedFetched] = useState<string | null>(null);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [loadingVehicles, setLoadingVehicles] = useState(false);
  const [selectedVehicle, setSelectedVehicle] = useState<Vehicle | null>(null);
  const [query, setQuery] = useState('');
  const [stops, setStops] = useState<Stop[]>([]);
  const [selectedStop, setSelectedStop] = useState<Stop | null>(null);
  const [departures, setDepartures] = useState<Departure[]>([]);
  const [routeQuery, setRouteQuery] = useState('');
  const [routes, setRoutes] = useState<RouteItem[]>([]);
  const [selectedRoute, setSelectedRoute] = useState<RouteItem | null>(null);
  const [routeDirections, setRouteDirections] = useState<RouteDirection[]>([]);
  const [loadingRoutes, setLoadingRoutes] = useState(false);
  const [loadingRoute, setLoadingRoute] = useState(false);
  const [loadingStops, setLoadingStops] = useState(false);
  const [loadingDepartures, setLoadingDepartures] = useState(false);
  const [alerts, setAlerts] = useState<AlertItem[]>([]);
  const [alertsUpdated, setAlertsUpdated] = useState<string | null>(null);
  const [alertsError, setAlertsError] = useState(false);
  const [favorites, setFavorites] = useState<Stop[]>([]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [registerMode, setRegisterMode] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const cameraRef = useRef<any>(null);
  const isAdmin = (user as any)?.role === 'admin';

  const loadVehicles = useCallback(async () => {
    setLoadingVehicles(true);
    try {
      const result = await apiFetch('/api/transit/vehicles');
      if (!result.ok) throw new Error(result.error || 'Źródło danych jest niedostępne.');
      setVehicles(result.vehicles || []);
      setFeedUpdated(result.updatedAt || null);
      setFeedFetched(result.fetchedAt || new Date().toISOString());
      setFeedError(null);
    } catch (error) {
      setFeedError(error instanceof Error ? error.message : 'Brak połączenia z danymi.');
    } finally { setLoadingVehicles(false); }
  }, []);

  const loadAlerts = useCallback(async () => {
    try {
      const result = await apiFetch('/api/transit/alerts');
      if (!result.ok) throw new Error('alerts unavailable');
      setAlerts(result.alerts || []);
      setAlertsUpdated(result.updatedAt || null);
      setAlertsError(false);
    } catch { setAlertsError(true); }
  }, []);

  const loadFavorites = useCallback(async () => {
    if (!session) { setFavorites([]); return; }
    try {
      const result = await apiFetch('/api/user/favorites');
      if (result.ok) setFavorites(result.favorites || []);
    } catch { /* favourites remain available after reconnect */ }
  }, [session]);

  useEffect(() => {
    loadVehicles();
    loadAlerts();
    const vehiclesTimer = setInterval(loadVehicles, 12_000);
    const alertsTimer = setInterval(loadAlerts, 120_000);
    return () => { clearInterval(vehiclesTimer); clearInterval(alertsTimer); };
  }, [loadVehicles, loadAlerts]);

  useEffect(() => { loadFavorites(); }, [loadFavorites]);

  useEffect(() => {
    if (tab !== 'stops' || query.trim().length < 2) { setStops([]); return; }
    let active = true;
    const timeout = setTimeout(async () => {
      setLoadingStops(true);
      try {
        const result = await apiFetch('/api/transit/stops?q=' + encodeURIComponent(query.trim()));
        if (active) setStops(result.stops || []);
      } catch {
        if (active) setStops([]);
      } finally { if (active) setLoadingStops(false); }
    }, 280);
    return () => { active = false; clearTimeout(timeout); };
  }, [query, tab]);

  useEffect(() => {
    if (tab !== 'lines') return;
    let active = true;
    const timeout = setTimeout(async () => {
      setLoadingRoutes(true);
      try {
        const result = await apiFetch('/api/transit/routes?q=' + encodeURIComponent(routeQuery.trim()));
        if (active) setRoutes(result.routes || []);
      } catch {
        if (active) setRoutes([]);
      } finally { if (active) setLoadingRoutes(false); }
    }, 220);
    return () => { active = false; clearTimeout(timeout); };
  }, [routeQuery, tab]);

  const geoJson = useMemo(() => ({
    type: 'FeatureCollection',
    features: vehicles.map((vehicle) => ({
      type: 'Feature',
      id: vehicle.id,
      properties: { id: vehicle.id, line: vehicle.line, mode: vehicle.mode },
      geometry: { type: 'Point', coordinates: [vehicle.longitude, vehicle.latitude] },
    })),
  }), [vehicles]);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([loadVehicles(), loadAlerts()]);
    setRefreshing(false);
  }, [loadVehicles, loadAlerts]);

  const centerOnMe = useCallback(async () => {
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== 'granted') {
        Alert.alert('Lokalizacja', 'Zezwól aplikacji na dostęp do lokalizacji, aby wyśrodkować mapę.');
        return;
      }
      const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      cameraRef.current?.setCamera({
        centerCoordinate: [position.coords.longitude, position.coords.latitude],
        zoomLevel: 15,
        animationDuration: 850,
      });
    } catch { Alert.alert('Lokalizacja', 'Nie udało się ustalić Twojej pozycji.'); }
  }, []);

  const openStop = useCallback(async (stop: Stop) => {
    Keyboard.dismiss();
    setSelectedStop(stop);
    setDepartures([]);
    setLoadingDepartures(true);
    try {
      const result = await apiFetch('/api/transit/departures?stop_id=' + encodeURIComponent(stop.stop_id));
      setDepartures(result.departures || []);
    } catch { setDepartures([]); }
    finally { setLoadingDepartures(false); }
  }, []);

  const openRoute = useCallback(async (route: RouteItem) => {
    Keyboard.dismiss();
    setSelectedRoute(route);
    setRouteDirections([]);
    setLoadingRoute(true);
    try {
      const result = await apiFetch('/api/transit/routes/' + encodeURIComponent(route.route_id));
      if (!result.ok) throw new Error(result.error || 'Nie udało się pobrać przebiegu linii.');
      setRouteDirections(result.directions || []);
    } catch (error) {
      Alert.alert('Linie', error instanceof Error ? error.message : 'Nie udało się pobrać przebiegu linii.');
    } finally { setLoadingRoute(false); }
  }, []);

  const saveStop = useCallback(async (stop: Stop) => {
    if (!session) {
      Alert.alert('Ulubione przystanki', 'Zaloguj się, aby synchronizować zapisane przystanki na koncie.');
      setTab('account');
      return;
    }
    try {
      await apiFetch('/api/user/favorites', { method: 'POST', body: JSON.stringify({ stopId: stop.stop_id }) });
      loadFavorites();
    } catch { Alert.alert('Błąd', 'Nie udało się zapisać przystanku.'); }
  }, [session, loadFavorites]);

  const removeFavorite = useCallback(async (stopId: string) => {
    try {
      await apiFetch('/api/user/favorites?stop_id=' + encodeURIComponent(stopId), { method: 'DELETE' });
      loadFavorites();
    } catch { Alert.alert('Błąd', 'Nie udało się usunąć przystanku.'); }
  }, [loadFavorites]);

  const submitAuth = useCallback(async () => {
    setAuthBusy(true); setAuthError('');
    try {
      if (registerMode) {
        await authClient.signUp.email({ email: email.trim(), password, name: displayName.trim() || email.split('@')[0] });
      } else {
        await authClient.signIn.email({ email: email.trim(), password });
      }
      setPassword('');
      loadFavorites();
    } catch (error: any) {
      setAuthError(error?.message || 'Nie udało się zalogować. Sprawdź dane i spróbuj ponownie.');
    } finally { setAuthBusy(false); }
  }, [registerMode, email, password, displayName, loadFavorites]);

  const signOut = useCallback(async () => {
    await authClient.signOut();
    setFavorites([]);
  }, []);

  const goToStops = useCallback(() => { setTab('stops'); setSelectedStop(null); }, []);

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.bg} />
      {tab === 'map' ? (
        <View style={styles.mapScreen}>
          <TransitMap
            style={StyleSheet.absoluteFill}
            mapStyle={MAP_STYLE}
            logoEnabled
            attributionEnabled
            compassEnabled={false}
            onPress={() => setSelectedVehicle(null)}
          >
            <Camera ref={cameraRef} centerCoordinate={WARSAW_CENTER} zoomLevel={11.3} />
            <ShapeSource id="vehicle-points" shape={geoJson as any} onPress={(event: any) => {
              const feature = event?.features?.[0];
              const vehicle = vehicles.find((v) => v.id === String(feature?.properties?.id ?? feature?.id));
              if (vehicle) setSelectedVehicle(vehicle);
            }}>
              <CircleLayer id="vehicle-dots" style={{
                circleRadius: 6.5,
                circleColor: ['match', ['get', 'mode'], 'tram', COLORS.orange, COLORS.blue],
                circleStrokeColor: '#FFFFFF',
                circleStrokeWidth: 1.5,
                circleOpacity: 0.96,
              } as any} />
            </ShapeSource>
          </TransitMap>

          <View style={styles.mapHeader}>
            <View style={styles.brandRow}>
              <View style={styles.brandIcon}><Navigation size={19} color="#07111F" strokeWidth={2.8} /></View>
              <View style={{ flex: 1 }}>
                <Text style={styles.brandName}>PROJEKT<Text style={styles.brandAccent}>WARS</Text></Text>
                <View style={styles.liveRow}><View style={[styles.livePulse, feedError ? styles.liveOffline : null]} /><Text style={styles.liveText}>{feedError ? 'BRAK DANYCH LIVE' : 'WARSZAWA NA ŻYWO'}</Text></View>
              </View>
              <Pressable onPress={refreshAll} style={styles.roundAction} accessibilityLabel="Odśwież dane"><RefreshCw size={18} color={COLORS.text} /></Pressable>
            </View>
            <Pressable style={styles.mapSearch} onPress={goToStops}>
              <Search size={19} color={COLORS.muted} />
              <Text style={styles.mapSearchPlaceholder}>Szukaj przystanku, ulicy lub linii</Text>
              <ChevronRight size={18} color={COLORS.muted} />
            </Pressable>
          </View>

          <View style={styles.mapTools}>
            <Pressable style={styles.mapTool} onPress={centerOnMe}><LocateFixed size={20} color={COLORS.text} /></Pressable>
            <View style={styles.mapLegend}>
              <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: COLORS.blue }]} /><Text style={styles.legendText}>Autobus</Text></View>
              <View style={styles.legendItem}><View style={[styles.legendDot, { backgroundColor: COLORS.orange }]} /><Text style={styles.legendText}>Tramwaj</Text></View>
            </View>
          </View>

          {selectedVehicle ? (
            <View style={styles.vehicleSheet}>
              <View style={styles.vehicleSheetTop}>
                <View style={[styles.lineBadge, { backgroundColor: selectedVehicle.mode === 'tram' ? COLORS.orange : COLORS.blue }]}><Text style={styles.lineBadgeText}>{selectedVehicle.line}</Text></View>
                <View style={{ flex: 1 }}><Text style={styles.vehicleSheetTitle}>{selectedVehicle.mode === 'tram' ? 'Tramwaj' : 'Autobus'} {selectedVehicle.sideNumber ? ' · ' + selectedVehicle.sideNumber : ''}</Text><Text style={styles.vehicleSheetSub}>Ostatni sygnał: {formatTime(selectedVehicle.timestamp)}</Text></View>
                <Pressable onPress={() => setSelectedVehicle(null)} hitSlop={12}><X size={20} color={COLORS.muted} /></Pressable>
              </View>
              <Text style={styles.vehicleCoordinates}>{selectedVehicle.latitude.toFixed(5)}° N, {selectedVehicle.longitude.toFixed(5)}° E</Text>
            </View>
          ) : null}

          <View style={styles.mapFooter}>
            <View style={styles.mapFooterStats}>
              <View><Text style={styles.mapStatValue}>{vehicles.length.toLocaleString('pl-PL')}</Text><Text style={styles.mapStatLabel}>POJAZDÓW LIVE</Text></View>
              <View style={styles.footerDivider} />
              <View><Text style={styles.mapStatValue}>{formatTime(feedUpdated)}</Text><Text style={styles.mapStatLabel}>CZAS DANYCH</Text></View>
              <View style={{ flex: 1 }} />
              <View style={styles.liveBadge}><Activity size={13} color={COLORS.green} /><Text style={styles.liveBadgeText}>{loadingVehicles ? 'SYNC' : feedError ? 'OFFLINE' : 'LIVE'}</Text></View>
            </View>
            <Text style={styles.attribution}>Dane: Miasto Stołeczne Warszawa · GTFS: Mikołaj Kuranowski</Text>
          </View>
        </View>
      ) : null}

      {tab === 'stops' ? (
        <View style={styles.page}>
          <View style={styles.pageTop}>
            <Text style={styles.pageEyebrow}>WYSZUKIWANIE</Text>
            <Text style={styles.pageTitle}>Przystanki</Text>
            <Text style={styles.pageDescription}>Znajdź przystanek i sprawdź najbliższe odjazdy.</Text>
            <View style={styles.searchInputWrap}>
              <Search color={COLORS.muted} size={19} />
              <TextInput value={query} onChangeText={setQuery} placeholder="Np. Centrum, Dworzec..." placeholderTextColor={COLORS.muted} style={styles.searchInput} returnKeyType="search" autoCorrect={false} />
              {query.length > 0 ? <Pressable onPress={() => setQuery('')}><X color={COLORS.muted} size={18} /></Pressable> : null}
            </View>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} tintColor={COLORS.cyan} />}>
            {selectedStop ? (
              <View style={styles.stopDetail}>
                <Pressable onPress={() => setSelectedStop(null)} style={styles.backRow}><ArrowLeft size={17} color={COLORS.cyan} /><Text style={styles.backText}>WYNIKI WYSZUKIWANIA</Text></Pressable>
                <View style={styles.stopDetailHeader}>
                  <View style={styles.stopIcon}><MapPin size={20} color={COLORS.cyan} /></View>
                  <View style={{ flex: 1 }}><Text style={styles.stopDetailTitle}>{selectedStop.stop_name}</Text><Text style={styles.stopDetailSub}>Przystanek {selectedStop.stop_code || selectedStop.stop_id}</Text></View>
                  <Pressable onPress={() => saveStop(selectedStop)} style={styles.starButton}><Star size={19} color={COLORS.orange} /></Pressable>
                </View>
                <SectionTitle title="Najbliższe odjazdy" subtitle="Według aktualnego rozkładu" />
                {loadingDepartures ? <ActivityIndicator color={COLORS.cyan} style={{ margin: 28 }} /> : departures.length ? departures.map((item, index) => (
                  <View key={item.trip_id + '-' + index} style={styles.departureRow}>
                    <View style={[styles.lineBadgeSmall, { backgroundColor: '#' + (item.route_color || '2865A8') }]}><Text style={styles.lineBadgeSmallText}>{item.line || '—'}</Text></View>
                    <View style={{ flex: 1 }}><Text style={styles.departureDestination} numberOfLines={1}>{item.trip_headsign || item.route_name || 'Kierunek nieznany'}</Text><Text style={styles.departureMode}>{item.route_type === 0 ? 'Tramwaj' : item.route_type === 1 ? 'Metro' : item.route_type === 2 ? 'Kolej' : 'Autobus'}</Text></View>
                    <View style={{ alignItems: 'flex-end' }}><Text style={styles.departureTime}>{(item.departure_time || '').slice(0, 5)}</Text><Text style={styles.departureIn}>{minsUntil(item.departure_time || '')}</Text></View>
                  </View>
                )) : <EmptyState icon={<CalendarClock color={COLORS.muted} size={28} />} title="Brak odjazdów" detail="Nie znaleziono najbliższych kursów. Sprawdź później lub wybierz inny przystanek." />}
              </View>
            ) : query.trim().length < 2 ? (
              <View style={{ padding: 20 }}>
                <SectionTitle title="Twoje przystanki" subtitle="Szybki dostęp do ulubionych" />
                {favorites.length ? favorites.map((stop) => (
                  <Pressable key={stop.stop_id} style={styles.favoriteRow} onPress={() => openStop(stop)}>
                    <View style={styles.stopIconSmall}><MapPin size={17} color={COLORS.cyan} /></View>
                    <View style={{ flex: 1 }}><Text style={styles.favoriteName}>{stop.stop_name || stop.stop_id}</Text><Text style={styles.favoriteMeta}>Zapisany przystanek</Text></View>
                    <Pressable onPress={() => removeFavorite(stop.stop_id)} hitSlop={12}><X size={17} color={COLORS.muted} /></Pressable>
                    <ChevronRight size={17} color={COLORS.muted} />
                  </Pressable>
                )) : <View style={styles.inlineEmpty}><Star size={18} color={COLORS.muted} /><Text style={styles.inlineEmptyText}>Wpisz nazwę przystanku, aby go znaleźć i dodać do ulubionych.</Text></View>}
              </View>
            ) : (
              <View style={{ paddingHorizontal: 20, paddingBottom: 40 }}>
                <SectionTitle title="Wyniki" subtitle={loadingStops ? 'Wyszukiwanie…' : stops.length + ' znalezionych przystanków'} />
                {loadingStops ? <ActivityIndicator color={COLORS.cyan} style={{ margin: 30 }} /> : stops.length ? stops.map((stop) => (
                  <Pressable key={stop.stop_id} style={styles.stopResult} onPress={() => openStop(stop)}>
                    <View style={styles.stopIconSmall}><MapPin size={17} color={COLORS.cyan} /></View>
                    <View style={{ flex: 1 }}><Text style={styles.stopResultName}>{stop.stop_name}</Text><Text style={styles.stopResultMeta}>Słupek {stop.stop_code || stop.stop_id}</Text></View>
                    <ChevronRight size={18} color={COLORS.muted} />
                  </Pressable>
                )) : <EmptyState icon={<Search size={28} color={COLORS.muted} />} title="Nie znaleziono" detail="Spróbuj wpisać krótszą nazwę lub fragment nazwy przystanku." />}
              </View>
            )}
          </ScrollView>
        </View>
      ) : null}

      {tab === 'lines' ? (
        <View style={styles.page}>
          <View style={styles.pageTop}>
            <Text style={styles.pageEyebrow}>WARSZAWSKI TRANSPORT PUBLICZNY</Text>
            <Text style={styles.pageTitle}>Linie</Text>
            <Text style={styles.pageDescription}>Przeglądaj linie autobusowe i tramwajowe oraz sprawdzaj ich przebieg i przystanki.</Text>
            {!selectedRoute ? (
              <View style={styles.searchInputWrap}>
                <Search color={COLORS.muted} size={19} />
                <TextInput value={routeQuery} onChangeText={setRouteQuery} placeholder="Szukaj numeru lub nazwy linii" placeholderTextColor={COLORS.muted} style={styles.searchInput} autoCorrect={false} />
                {routeQuery.length > 0 ? <Pressable onPress={() => setRouteQuery('')}><X color={COLORS.muted} size={18} /></Pressable> : null}
              </View>
            ) : null}
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} tintColor={COLORS.cyan} />}>
            {selectedRoute ? (
              <View style={styles.routeDetail}>
                <Pressable onPress={() => setSelectedRoute(null)} style={styles.backRow}><ArrowLeft size={17} color={COLORS.cyan} /><Text style={styles.backText}>WRÓĆ DO LISTY LINII</Text></Pressable>
                <View style={styles.routeDetailHeader}>
                  <View style={[styles.lineBadge, { backgroundColor: '#' + (selectedRoute.route_color || '2865A8') }]}><Text style={styles.lineBadgeText}>{selectedRoute.route_short_name || '—'}</Text></View>
                  <View style={{ flex: 1 }}><Text style={styles.routeDetailTitle}>{selectedRoute.route_long_name || (selectedRoute.route_type === 0 ? 'Linia tramwajowa' : selectedRoute.route_type === 1 ? 'Linia metra' : selectedRoute.route_type === 2 ? 'Linia kolejowa' : 'Linia autobusowa')}</Text><Text style={styles.stopDetailSub}>{selectedRoute.route_type === 0 ? 'TRAMWAJ' : selectedRoute.route_type === 1 ? 'METRO' : selectedRoute.route_type === 2 ? 'KOLEJ' : 'AUTOBUS'} · {routeDirections.length} wariantów trasy</Text></View>
                </View>
                {loadingRoute ? <ActivityIndicator color={COLORS.cyan} style={{ margin: 30 }} /> : routeDirections.length ? routeDirections.map((direction, directionIndex) => (
                  <View key={direction.directionId + '-' + (direction.headsign || directionIndex)} style={styles.directionCard}>
                    <View style={styles.directionHeading}><View style={styles.directionNumber}><Text style={styles.directionNumberText}>{directionIndex + 1}</Text></View><View style={{ flex: 1 }}><Text style={styles.directionTitle}>{direction.headsign || 'Kierunek ' + (directionIndex + 1)}</Text><Text style={styles.sectionSubtitle}>{direction.stops.length} przystanków na trasie</Text></View><ChevronDown size={17} color={COLORS.muted} /></View>
                    <View style={styles.routeStops}>
                      {direction.stops.map((stop, index) => (
                        <Pressable key={direction.directionId + '-' + stop.stop_id + '-' + index} style={styles.routeStopRow} onPress={() => { setTab('stops'); openStop(stop); }}>
                          <View style={styles.routeStopRail}><View style={[styles.routeStopDot, index === 0 && styles.routeStopDotFirst, index === direction.stops.length - 1 && styles.routeStopDotLast]} />{index < direction.stops.length - 1 ? <View style={styles.routeStopLine} /> : null}</View>
                          <View style={{ flex: 1 }}><Text style={styles.routeStopName}>{stop.stop_name}</Text><Text style={styles.routeStopMeta}>Słupek {stop.stop_code || stop.stop_id}</Text></View>
                          <ChevronRight size={16} color={COLORS.muted} />
                        </Pressable>
                      ))}
                    </View>
                  </View>
                )) : <EmptyState icon={<Navigation size={28} color={COLORS.muted} />} title="Brak danych o przebiegu" detail="Nie udało się pobrać listy przystanków dla tej linii." />}
              </View>
            ) : (
              <View style={{ paddingHorizontal: 20, paddingBottom: 36 }}>
                <SectionTitle title="Dostępne linie" subtitle={loadingRoutes ? 'Pobieranie danych…' : routes.length + ' pozycji w rozkładzie'} />
                {loadingRoutes ? <ActivityIndicator color={COLORS.cyan} style={{ margin: 30 }} /> : routes.length ? routes.map((route) => (
                  <Pressable key={route.route_id} style={styles.routeResult} onPress={() => openRoute(route)}>
                    <View style={[styles.lineBadge, { backgroundColor: '#' + (route.route_color || '2865A8') }]}><Text style={styles.lineBadgeText}>{route.route_short_name || '—'}</Text></View>
                    <View style={{ flex: 1 }}><Text style={styles.routeResultTitle}>{route.route_long_name || (route.route_type === 0 ? 'Linia tramwajowa' : route.route_type === 1 ? 'Linia metra' : route.route_type === 2 ? 'Linia kolejowa' : 'Linia autobusowa')}</Text><Text style={styles.routeResultMeta}>{route.route_type === 0 ? 'TRAMWAJ' : route.route_type === 1 ? 'METRO' : route.route_type === 2 ? 'KOLEJ' : 'AUTOBUS'}</Text></View>
                    {route.route_type === 0 ? <TramFront size={18} color={COLORS.orange} /> : <Bus size={18} color={COLORS.blue} />}
                    <ChevronRight size={17} color={COLORS.muted} />
                  </Pressable>
                )) : <EmptyState icon={<Search size={28} color={COLORS.muted} />} title="Nie znaleziono linii" detail="Wpisz numer linii lub fragment nazwy trasy." />}
              </View>
            )}
          </ScrollView>
        </View>
      ) : null}
      {tab === 'alerts' ? (
        <View style={styles.page}>
          <View style={styles.pageTop}>
            <Text style={styles.pageEyebrow}>WARSZAWSKI TRANSPORT PUBLICZNY</Text>
            <Text style={styles.pageTitle}>Komunikaty</Text>
            <Text style={styles.pageDescription}>Zmiany tras, utrudnienia i informacje dla pasażerów.</Text>
          </View>
          <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refreshAll} tintColor={COLORS.cyan} />}>
            <View style={{ paddingHorizontal: 20, paddingBottom: 40 }}>
              <View style={styles.alertSummary}><View style={styles.alertSummaryIcon}><AlertTriangle size={20} color={COLORS.orange} /></View><View style={{ flex: 1 }}><Text style={styles.alertSummaryTitle}>{alerts.length} komunikatów w źródle</Text><Text style={styles.alertSummarySub}>Aktualizacja: {formatTime(alertsUpdated)}</Text></View><Pressable onPress={loadAlerts}><RefreshCw size={17} color={COLORS.cyan} /></Pressable></View>
              {alertsError ? <View style={styles.errorBanner}><Text style={styles.errorBannerText}>Nie udało się odświeżyć komunikatów. Widoczne dane mogą być nieaktualne.</Text></View> : null}
              {alerts.length ? alerts.map((item) => (
                <View key={item.id} style={styles.alertCard}>
                  <View style={styles.alertCardTop}><View style={styles.alertPill}><Text style={styles.alertPillText}>{item.lines.length ? 'LINIE ' + item.lines.slice(0, 5).join(', ') + (item.lines.length > 5 ? ' +' + (item.lines.length - 5) : '') : 'CAŁA SIEĆ'}</Text></View><Text style={styles.alertEffect}>{item.effect.replaceAll('_', ' ')}</Text></View>
                  <Text style={styles.alertTitle}>{item.title}</Text>
                  <Text style={styles.alertDescription} numberOfLines={8}>{item.description}</Text>
                  {item.url ? <Pressable style={styles.alertLink} onPress={() => Alert.alert('Komunikat WTP', item.url || '')}><Text style={styles.alertLinkText}>Szczegóły komunikatu</Text><ArrowUpRight size={15} color={COLORS.cyan} /></Pressable> : null}
                </View>
              )) : <EmptyState icon={<Check size={28} color={COLORS.green} />} title="Brak komunikatów" detail="W tej chwili źródło nie zwraca żadnych aktywnych komunikatów." />}
              <Text style={styles.attributionBlock}>Źródło: Warszawski Transport Publiczny · Miasto Stołeczne Warszawa · GTFS przygotowany przez Mikołaja Kuranowskiego.</Text>
            </View>
          </ScrollView>
        </View>
      ) : null}

      {tab === 'account' ? (
        <View style={styles.page}>
          <View style={styles.pageTop}>
            <Text style={styles.pageEyebrow}>PROFIL I SYNCHRONIZACJA</Text>
            <Text style={styles.pageTitle}>Twoje konto</Text>
            <Text style={styles.pageDescription}>Zapisuj ulubione przystanki i korzystaj z nich na każdym urządzeniu.</Text>
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 42 }}>
            {sessionPending ? <ActivityIndicator color={COLORS.cyan} style={{ margin: 40 }} /> : session ? (
              <>
                <View style={styles.accountCard}>
                  <View style={styles.avatar}><UserRound size={25} color={COLORS.cyan} /></View>
                  <View style={{ flex: 1 }}><Text style={styles.accountName}>{session.user.name}</Text><Text style={styles.accountEmail}>{session.user.email}</Text></View>
                  {isAdmin ? <View style={styles.adminBadge}><ShieldCheck size={13} color={COLORS.green} /><Text style={styles.adminBadgeText}>ADMIN</Text></View> : null}
                </View>
                <View style={styles.accountStatRow}>
                  <View style={styles.accountStat}><Text style={styles.accountStatValue}>{favorites.length}</Text><Text style={styles.accountStatLabel}>ULUBIONE</Text></View>
                  <View style={styles.accountStat}><Text style={styles.accountStatValue}>12 s</Text><Text style={styles.accountStatLabel}>ODŚWIEŻANIE GPS</Text></View>
                  <View style={styles.accountStat}><Text style={styles.accountStatValue}>PL</Text><Text style={styles.accountStatLabel}>JĘZYK</Text></View>
                </View>
                {isAdmin ? (
                  <View style={styles.adminPanel}>
                    <View style={styles.adminHeading}><ShieldCheck color={COLORS.green} size={19} /><Text style={styles.adminTitle}>Panel administracyjny</Text></View>
                    <Text style={styles.adminCopy}>Konto administratora zostało rozpoznane po stronie serwera. Dostęp administracyjny nie jest przyznawany na podstawie ustawień telefonu.</Text>
                    <View style={styles.adminHealth}><View style={[styles.healthDot, { backgroundColor: feedError ? COLORS.red : COLORS.green }]} /><Text style={styles.adminHealthText}>Feed pojazdów: {feedError ? 'problem z połączeniem' : 'działa'}</Text></View>
                    <View style={styles.adminHealth}><View style={[styles.healthDot, { backgroundColor: alertsError ? COLORS.red : COLORS.green }]} /><Text style={styles.adminHealthText}>Komunikaty: {alertsError ? 'problem z połączeniem' : 'działają'}</Text></View>
                  </View>
                ) : null}
                <Pressable style={styles.signOutButton} onPress={signOut}><LogOut size={18} color={COLORS.red} /><Text style={styles.signOutText}>Wyloguj się</Text></Pressable>
              </>
            ) : (
              <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
                <View style={styles.authCard}>
                  <View style={styles.authIcon}><UserRound size={26} color={COLORS.cyan} /></View>
                  <Text style={styles.authTitle}>{registerMode ? 'Utwórz konto' : 'Witaj ponownie'}</Text>
                  <Text style={styles.authDescription}>{registerMode ? 'Załóż konto, aby synchronizować ulubione przystanki.' : 'Zaloguj się, aby mieć swoje przystanki zawsze pod ręką.'}</Text>
                  {registerMode ? <TextInput value={displayName} onChangeText={setDisplayName} placeholder="Nazwa użytkownika" placeholderTextColor={COLORS.muted} style={styles.authInput} autoCapitalize="words" /> : null}
                  <TextInput value={email} onChangeText={setEmail} placeholder="Adres e-mail" placeholderTextColor={COLORS.muted} style={styles.authInput} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
                  <TextInput value={password} onChangeText={setPassword} placeholder="Hasło (min. 8 znaków)" placeholderTextColor={COLORS.muted} style={styles.authInput} secureTextEntry />
                  {authError ? <Text style={styles.authError}>{authError}</Text> : null}
                  <Pressable style={[styles.primaryButton, authBusy && { opacity: 0.65 }]} onPress={submitAuth} disabled={authBusy}>
                    {authBusy ? <ActivityIndicator color={COLORS.bg} /> : <><Text style={styles.primaryButtonText}>{registerMode ? 'Utwórz konto' : 'Zaloguj się'}</Text><ChevronRight size={18} color={COLORS.bg} /></>}
                  </Pressable>
                  <Pressable onPress={() => { setRegisterMode(!registerMode); setAuthError(''); }} style={styles.authSwitch}><Text style={styles.authSwitchText}>{registerMode ? 'Masz już konto? Zaloguj się' : 'Nie masz konta? Zarejestruj się'}</Text></Pressable>
                </View>
              </KeyboardAvoidingView>
            )}
            <View style={styles.aboutCard}>
              <Text style={styles.aboutTitle}>O aplikacji</Text>
              <Text style={styles.aboutCopy}>ProjektWars · wersja 1.0</Text>
              <Text style={styles.aboutCopy}>Dane transportowe: Miasto Stołeczne Warszawa i Warszawski Transport Publiczny.</Text>
              <Text style={styles.aboutCopy}>Mapa: © OpenStreetMap contributors · OpenFreeMap.</Text>
              <Text style={styles.aboutCopy}>Feed GTFS: Mikołaj Kuranowski, mkuran.pl.</Text>
            </View>
          </ScrollView>
        </View>
      ) : null}

      <View style={styles.tabBar}>
        <TabButton active={tab === 'map'} label="Mapa" icon={<Navigation size={19} />} onPress={() => setTab('map')} />
        <TabButton active={tab === 'stops'} label="Przystanki" icon={<MapPin size={19} />} onPress={() => { setSelectedStop(null); setTab('stops'); }} />
        <TabButton active={tab === 'lines'} label="Linie" icon={<Bus size={19} />} onPress={() => { setSelectedRoute(null); setTab('lines'); }} />
        <TabButton active={tab === 'alerts'} label="Komunikaty" icon={<AlertTriangle size={19} />} onPress={() => setTab('alerts')} badge={alerts.length > 0} />
        <TabButton active={tab === 'account'} label="Konto" icon={<UserRound size={19} />} onPress={() => setTab('account')} />
      </View>
    </SafeAreaView>
  );
}

function TabButton({ active, label, icon, onPress, badge }: { active: boolean; label: string; icon: React.ReactNode; onPress: () => void; badge?: boolean }) {
  return (
    <Pressable onPress={onPress} style={styles.tabButton}>
      <View style={[styles.tabIcon, active && styles.tabIconActive]}>
        {React.cloneElement(icon as React.ReactElement<any>, { color: active ? COLORS.cyan : COLORS.muted, strokeWidth: active ? 2.4 : 1.9 })}
        {badge ? <View style={styles.tabDot} /> : null}
      </View>
      <Text style={[styles.tabLabel, active && styles.tabLabelActive]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  mapScreen: { flex: 1, backgroundColor: COLORS.bg },
  mapHeader: { position: 'absolute', top: 10, left: 16, right: 16, gap: 14 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  brandIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: COLORS.cyan, alignItems: 'center', justifyContent: 'center' },
  brandName: { color: COLORS.text, fontSize: 16, fontWeight: '900', letterSpacing: 1.8 },
  brandAccent: { color: COLORS.cyan },
  liveRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3 },
  livePulse: { width: 6, height: 6, borderRadius: 4, backgroundColor: COLORS.green },
  liveOffline: { backgroundColor: COLORS.red },
  liveText: { color: COLORS.muted, fontSize: 9, fontWeight: '800', letterSpacing: 1.2 },
  roundAction: { width: 40, height: 40, borderRadius: 15, backgroundColor: '#102239EE', borderWidth: 1, borderColor: '#34506B', alignItems: 'center', justifyContent: 'center' },
  mapSearch: { height: 50, borderRadius: 17, backgroundColor: '#0C1A2BEE', borderWidth: 1, borderColor: '#314A64', paddingHorizontal: 15, flexDirection: 'row', alignItems: 'center', gap: 10 },
  mapSearchPlaceholder: { flex: 1, color: '#A8B9CC', fontSize: 13, fontWeight: '500' },
  mapTools: { position: 'absolute', top: 135, right: 16, alignItems: 'flex-end', gap: 10 },
  mapTool: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0C1A2BEE', borderWidth: 1, borderColor: '#314A64' },
  mapLegend: { backgroundColor: '#0C1A2BDD', borderWidth: 1, borderColor: '#314A64', borderRadius: 14, paddingVertical: 9, paddingHorizontal: 11, gap: 7 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  legendDot: { width: 8, height: 8, borderRadius: 5 },
  legendText: { color: COLORS.text, fontSize: 10, fontWeight: '700' },
  vehicleDot: { width: 10, height: 10, borderRadius: 6 },
  vehicleSheet: { position: 'absolute', bottom: 116, left: 16, right: 16, padding: 15, borderRadius: 19, backgroundColor: '#102238F5', borderWidth: 1, borderColor: '#36516D' },
  vehicleSheetTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  vehicleSheetTitle: { color: COLORS.text, fontSize: 14, fontWeight: '800' },
  vehicleSheetSub: { color: COLORS.muted, fontSize: 11, marginTop: 3 },
  vehicleCoordinates: { color: COLORS.muted, fontSize: 10, marginTop: 10 },
  mapFooter: { position: 'absolute', bottom: 12, left: 16, right: 16, borderRadius: 18, backgroundColor: '#0C1A2BEF', borderWidth: 1, borderColor: '#314A64', paddingHorizontal: 14, paddingVertical: 11 },
  mapFooterStats: { flexDirection: 'row', alignItems: 'center', gap: 13 },
  mapStatValue: { color: COLORS.text, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  mapStatLabel: { color: COLORS.muted, fontSize: 8, letterSpacing: 1, fontWeight: '800', marginTop: 2 },
  footerDivider: { width: 1, height: 26, backgroundColor: COLORS.line },
  liveBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 6, borderRadius: 9, backgroundColor: '#193C37' },
  liveBadgeText: { color: COLORS.green, fontWeight: '900', fontSize: 9, letterSpacing: 1 },
  attribution: { color: '#8096AE', fontSize: 8, marginTop: 8 },
  tabBar: { height: 70, backgroundColor: '#0B1726', borderTopWidth: 1, borderTopColor: '#1B2C40', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingBottom: Platform.OS === 'android' ? 3 : 7 },
  tabButton: { width: '20%', height: 61, alignItems: 'center', justifyContent: 'center', gap: 4 },
  tabIcon: { width: 35, height: 31, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  tabIconActive: { backgroundColor: '#153B4A' },
  tabDot: { position: 'absolute', top: 3, right: 2, width: 6, height: 6, borderRadius: 3, backgroundColor: COLORS.orange },
  tabLabel: { color: COLORS.muted, fontSize: 9, fontWeight: '700' },
  tabLabelActive: { color: COLORS.cyan },
  page: { flex: 1, backgroundColor: COLORS.bg },
  pageTop: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 18 },
  pageEyebrow: { color: COLORS.cyan, fontWeight: '900', fontSize: 9, letterSpacing: 1.8, marginBottom: 8 },
  pageTitle: { color: COLORS.text, fontSize: 30, lineHeight: 36, fontWeight: '900', letterSpacing: -0.8 },
  pageDescription: { color: COLORS.muted, fontSize: 12, lineHeight: 18, marginTop: 7, maxWidth: 310 },
  searchInputWrap: { height: 49, borderRadius: 15, borderWidth: 1, borderColor: '#2A415A', backgroundColor: COLORS.panel, marginTop: 19, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 13 },
  searchInput: { flex: 1, color: COLORS.text, fontSize: 13, paddingVertical: 0 },
  sectionHeading: { marginTop: 11, marginBottom: 12 },
  sectionTitle: { color: COLORS.text, fontSize: 16, fontWeight: '800' },
  sectionSubtitle: { color: COLORS.muted, fontSize: 10, marginTop: 4 },
  stopResult: { flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line, paddingVertical: 14 },
  stopIconSmall: { width: 36, height: 36, backgroundColor: '#163443', borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  stopResultName: { color: COLORS.text, fontSize: 13, fontWeight: '800' },
  stopResultMeta: { color: COLORS.muted, fontSize: 10, marginTop: 3 },
  stopDetail: { paddingHorizontal: 20, paddingBottom: 30 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6, marginBottom: 17 },
  backText: { color: COLORS.cyan, letterSpacing: 1, fontSize: 9, fontWeight: '900' },
  stopDetailHeader: { flexDirection: 'row', alignItems: 'center', gap: 11, marginBottom: 15 },
  stopIcon: { width: 44, height: 44, borderRadius: 15, backgroundColor: '#163443', alignItems: 'center', justifyContent: 'center' },
  stopDetailTitle: { color: COLORS.text, fontWeight: '900', fontSize: 16 },
  stopDetailSub: { color: COLORS.muted, fontSize: 10, marginTop: 4 },
  starButton: { width: 39, height: 39, borderRadius: 13, borderWidth: 1, borderColor: '#4F412B', backgroundColor: '#3A2D1B', alignItems: 'center', justifyContent: 'center' },
  departureRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  lineBadge: { minWidth: 42, height: 37, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 7 },
  lineBadgeText: { color: '#08111E', fontSize: 14, fontWeight: '900' },
  lineBadgeSmall: { minWidth: 42, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  lineBadgeSmallText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  departureDestination: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  departureMode: { color: COLORS.muted, fontSize: 9, marginTop: 3 },
  departureTime: { color: COLORS.text, fontSize: 16, fontWeight: '900', fontVariant: ['tabular-nums'] },
  routeResult: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  routeResultTitle: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  routeResultMeta: { color: COLORS.muted, fontSize: 8, letterSpacing: 0.9, fontWeight: '900', marginTop: 4 },
  routeDetail: { paddingHorizontal: 20, paddingBottom: 34 },
  routeDetailHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 },
  routeDetailTitle: { color: COLORS.text, fontSize: 14, fontWeight: '900' },
  directionCard: { backgroundColor: COLORS.panel, borderRadius: 16, borderWidth: 1, borderColor: COLORS.line, padding: 13, marginBottom: 12 },
  directionHeading: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingBottom: 9 },
  directionNumber: { width: 30, height: 30, borderRadius: 10, backgroundColor: '#17394A', alignItems: 'center', justifyContent: 'center' },
  directionNumberText: { color: COLORS.cyan, fontWeight: '900', fontSize: 11 },
  directionTitle: { color: COLORS.text, fontSize: 12, fontWeight: '900' },
  routeStops: { marginTop: 4 },
  routeStopRow: { minHeight: 47, flexDirection: 'row', alignItems: 'center', gap: 10 },
  routeStopRail: { width: 19, minHeight: 47, alignItems: 'center', justifyContent: 'flex-start' },
  routeStopDot: { width: 9, height: 9, borderRadius: 5, borderWidth: 2, borderColor: COLORS.blue, backgroundColor: COLORS.panel, zIndex: 2, marginTop: 9 },
  routeStopDotFirst: { borderColor: COLORS.green, backgroundColor: COLORS.green },
  routeStopDotLast: { borderColor: COLORS.orange, backgroundColor: COLORS.orange },
  routeStopLine: { position: 'absolute', top: 17, bottom: -7, width: 2, backgroundColor: '#2C4E68' },
  routeStopName: { color: COLORS.text, fontSize: 11, fontWeight: '700' },
  routeStopMeta: { color: COLORS.muted, fontSize: 8, marginTop: 3 },
  departureIn: { color: COLORS.cyan, fontSize: 9, marginTop: 2, fontWeight: '800' },
  favoriteRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, borderBottomColor: COLORS.line, borderBottomWidth: 1 },
  favoriteName: { color: COLORS.text, fontSize: 12, fontWeight: '800' },
  favoriteMeta: { color: COLORS.muted, fontSize: 9, marginTop: 3 },
  inlineEmpty: { flexDirection: 'row', gap: 10, backgroundColor: COLORS.panel, padding: 14, borderRadius: 14, alignItems: 'center' },
  inlineEmptyText: { color: COLORS.muted, fontSize: 11, lineHeight: 17, flex: 1 },
  emptyState: { alignItems: 'center', justifyContent: 'center', padding: 30, gap: 9 },
  emptyTitle: { color: COLORS.text, fontWeight: '800', fontSize: 14 },
  emptyText: { color: COLORS.muted, fontSize: 11, textAlign: 'center', lineHeight: 17, maxWidth: 260 },
  alertSummary: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: 16, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.line, gap: 11, marginBottom: 14 },
  alertSummaryIcon: { width: 39, height: 39, borderRadius: 13, backgroundColor: '#3D321F', alignItems: 'center', justifyContent: 'center' },
  alertSummaryTitle: { color: COLORS.text, fontWeight: '800', fontSize: 12 },
  alertSummarySub: { color: COLORS.muted, fontSize: 10, marginTop: 4 },
  errorBanner: { backgroundColor: '#40242E', padding: 12, borderRadius: 12, marginBottom: 12 },
  errorBannerText: { color: '#FFD4D8', fontSize: 10, lineHeight: 15 },
  alertCard: { backgroundColor: COLORS.panel, borderRadius: 17, borderWidth: 1, borderColor: COLORS.line, padding: 15, marginBottom: 12 },
  alertCardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 11, gap: 8 },
  alertPill: { backgroundColor: '#183B4B', paddingVertical: 5, paddingHorizontal: 8, borderRadius: 7 },
  alertPillText: { color: COLORS.cyan, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  alertEffect: { color: COLORS.orange, fontSize: 8, fontWeight: '800' },
  alertTitle: { color: COLORS.text, fontSize: 14, lineHeight: 19, fontWeight: '900' },
  alertDescription: { color: '#A7B8CB', fontSize: 11, lineHeight: 17, marginTop: 8 },
  alertLink: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 11 },
  alertLinkText: { color: COLORS.cyan, fontSize: 10, fontWeight: '800' },
  attributionBlock: { color: COLORS.muted, fontSize: 9, lineHeight: 14, marginTop: 12 },
  accountCard: { backgroundColor: COLORS.panel, padding: 16, borderRadius: 18, borderWidth: 1, borderColor: COLORS.line, flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatar: { width: 47, height: 47, backgroundColor: '#163443', borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  accountName: { color: COLORS.text, fontSize: 15, fontWeight: '900' },
  accountEmail: { color: COLORS.muted, fontSize: 10, marginTop: 4 },
  adminBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#193C37', borderRadius: 8, paddingVertical: 5, paddingHorizontal: 7 },
  adminBadgeText: { color: COLORS.green, fontWeight: '900', fontSize: 8 },
  accountStatRow: { flexDirection: 'row', gap: 9, marginTop: 12 },
  accountStat: { flex: 1, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: COLORS.line, borderRadius: 14, padding: 12 },
  accountStatValue: { color: COLORS.text, fontSize: 17, fontWeight: '900' },
  accountStatLabel: { color: COLORS.muted, fontSize: 7, fontWeight: '900', letterSpacing: 0.8, marginTop: 5 },
  adminPanel: { marginTop: 14, backgroundColor: '#10271F', borderWidth: 1, borderColor: '#265444', borderRadius: 16, padding: 15 },
  adminHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  adminTitle: { color: COLORS.green, fontSize: 13, fontWeight: '900' },
  adminCopy: { color: '#B3C9C0', fontSize: 10, lineHeight: 16, marginTop: 9 },
  adminHealth: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 10 },
  healthDot: { width: 7, height: 7, borderRadius: 4 },
  adminHealthText: { color: '#D5E7DF', fontSize: 10 },
  signOutButton: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, backgroundColor: COLORS.panel, borderWidth: 1, borderColor: '#53313A', padding: 14, borderRadius: 14, marginTop: 15 },
  signOutText: { color: COLORS.red, fontSize: 12, fontWeight: '900' },
  authCard: { backgroundColor: COLORS.panel, borderRadius: 19, borderWidth: 1, borderColor: COLORS.line, padding: 18 },
  authIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#163443', marginBottom: 14 },
  authTitle: { color: COLORS.text, fontSize: 21, fontWeight: '900' },
  authDescription: { color: COLORS.muted, fontSize: 11, lineHeight: 17, marginTop: 7, marginBottom: 17 },
  authInput: { borderWidth: 1, borderColor: '#2A415A', backgroundColor: '#0B1726', color: COLORS.text, borderRadius: 12, height: 47, paddingHorizontal: 13, marginBottom: 10, fontSize: 12 },
  authError: { color: '#FFABB3', fontSize: 10, marginBottom: 10 },
  primaryButton: { height: 48, backgroundColor: COLORS.cyan, borderRadius: 13, flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 2 },
  primaryButtonText: { color: COLORS.bg, fontSize: 12, fontWeight: '900' },
  authSwitch: { padding: 14, alignItems: 'center' },
  authSwitchText: { color: COLORS.cyan, fontSize: 10, fontWeight: '800' },
  aboutCard: { marginTop: 15, padding: 15, backgroundColor: COLORS.panel, borderRadius: 15, borderWidth: 1, borderColor: COLORS.line },
  aboutTitle: { color: COLORS.text, fontSize: 12, fontWeight: '900', marginBottom: 8 },
  aboutCopy: { color: COLORS.muted, fontSize: 9, lineHeight: 15, marginTop: 3 },
});
