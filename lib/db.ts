import { Pool } from 'pg';

const connectionString = process.env.DATABASE_URL;
if (!connectionString && process.env.NODE_ENV === 'production') console.warn('DATABASE_URL is not configured.');

export const pool = new Pool({
  connectionString: connectionString || 'postgres://placeholder:placeholder@localhost:5432/placeholder',
  ssl: connectionString ? { rejectUnauthorized: false } : undefined,
  max: 5,
  idleTimeoutMillis: 20_000,
  connectionTimeoutMillis: 10_000,
});

let schemaReady: Promise<void> | undefined;
export function ensureTransitSchema() {
  if (!connectionString) throw new Error('DATABASE_URL is not configured.');
  schemaReady ??= (async () => {
    await pool.query(`CREATE TABLE IF NOT EXISTS user_favorites (
      user_id text NOT NULL REFERENCES "user"("id") ON DELETE CASCADE,
      stop_id text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (user_id, stop_id)
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS gtfs_stops (
      stop_id text PRIMARY KEY, stop_code text, stop_name text NOT NULL, stop_desc text,
      stop_lat double precision NOT NULL, stop_lon double precision NOT NULL,
      location_type integer DEFAULT 0, parent_station text, wheelchair_boarding integer DEFAULT 0
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS gtfs_stops_name_idx ON gtfs_stops USING gin (to_tsvector('simple', stop_name))`);
    await pool.query(`CREATE INDEX IF NOT EXISTS gtfs_stops_geo_idx ON gtfs_stops (stop_lat, stop_lon)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS gtfs_routes (
      route_id text PRIMARY KEY, agency_id text, route_short_name text, route_long_name text,
      route_desc text, route_type integer NOT NULL DEFAULT 3, route_color text, route_text_color text
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS gtfs_trips (
      trip_id text PRIMARY KEY, route_id text NOT NULL REFERENCES gtfs_routes(route_id) ON DELETE CASCADE,
      service_id text NOT NULL, trip_headsign text, direction_id integer, block_id text, shape_id text
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS gtfs_trips_service_idx ON gtfs_trips(service_id)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS gtfs_stop_times (
      trip_id text NOT NULL REFERENCES gtfs_trips(trip_id) ON DELETE CASCADE,
      stop_sequence integer NOT NULL, stop_id text NOT NULL REFERENCES gtfs_stops(stop_id) ON DELETE CASCADE,
      arrival_time text, departure_time text, pickup_type integer DEFAULT 0, drop_off_type integer DEFAULT 0,
      PRIMARY KEY (trip_id, stop_sequence)
    )`);
    await pool.query(`CREATE INDEX IF NOT EXISTS gtfs_stop_times_departure_idx ON gtfs_stop_times(stop_id, departure_time)`);
    await pool.query(`CREATE TABLE IF NOT EXISTS gtfs_calendar (
      service_id text PRIMARY KEY, monday integer, tuesday integer, wednesday integer,
      thursday integer, friday integer, saturday integer, sunday integer,
      start_date text NOT NULL, end_date text NOT NULL
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS gtfs_calendar_dates (
      service_id text NOT NULL, date text NOT NULL, exception_type integer NOT NULL,
      PRIMARY KEY (service_id, date)
    )`);
    await pool.query(`CREATE TABLE IF NOT EXISTS gtfs_import_meta (
      id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1), feed_url text NOT NULL,
      imported_at timestamptz NOT NULL DEFAULT now(), feed_version text
    )`);
  })().catch((error) => { schemaReady = undefined; throw error; });
  return schemaReady;
}
