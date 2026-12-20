import { Pool } from 'pg';
import { unzipSync } from 'fflate';
import { parse } from 'csv-parse';
import { Readable } from 'node:stream';

const DATABASE_URL = process.env.DATABASE_URL;
if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
const FEED_URL = 'https://mkuran.pl/gtfs/warsaw.zip';
const pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false }, max: 2, connectionTimeoutMillis: 20_000 });

async function ensureSchema() {
  const { rows } = await pool.query("SELECT to_regclass('public.gtfs_stops') AS exists");
  if (!rows[0].exists) throw new Error('Backend schema is not initialized. Call /api/health and retry.');
}
async function* rowsFromZip(files, name) {
  const file = files[`${name}.txt`];
  if (!file) return;
  const parser = Readable.from([Buffer.from(file)]).pipe(parse({ columns: true, bom: true, relax_quotes: true, skip_empty_lines: true, trim: true }));
  for await (const row of parser) yield row;
}
async function importTable(client, table, fileMap, columns, values, conflict, pageSize = 250) {
  let batch = [];
  let count = 0;
  const flush = async () => {
    if (!batch.length) return;
    const params = [];
    const tuples = batch.map((row, i) => {
      const start = i * columns.length;
      values(row).forEach((value) => params.push(value ?? null));
      return `(${columns.map((_, j) => `$${start + j + 1}`).join(',')})`;
    });
    await client.query(`INSERT INTO ${table} (${columns.join(',')}) VALUES ${tuples.join(',')} ${conflict}`, params);
    count += batch.length;
    batch = [];
  };
  for await (const row of rowsFromZip(fileMap, table.replace('gtfs_', ''))) {
    batch.push(row);
    if (batch.length >= pageSize) await flush();
  }
  await flush();
  console.log(`  ${table}: ${count.toLocaleString('en-US')} records`);
}

const client = await pool.connect();
try {
  await ensureSchema();
  console.log('Downloading current Warsaw GTFS feed…');
  const response = await fetch(FEED_URL, { signal: AbortSignal.timeout(120_000) });
  if (!response.ok) throw new Error(`GTFS download failed: HTTP ${response.status}`);
  const zip = new Uint8Array(await response.arrayBuffer());
  console.log(`Downloaded ${(zip.byteLength / 1024 / 1024).toFixed(1)} MiB. Extracting…`);
  const files = unzipSync(zip);
  for (const required of ['stops.txt', 'routes.txt', 'trips.txt', 'stop_times.txt']) {
    if (!files[required]) throw new Error(`GTFS feed is missing required file: ${required}`);
  }
  if (!files['calendar.txt'] && !files['calendar_dates.txt']) {
    throw new Error('GTFS feed must contain calendar.txt or calendar_dates.txt. Found: ' + Object.keys(files).filter((name) => name.endsWith('.txt')).join(', '));
  }
  console.log('Calendar files:', ['calendar.txt', 'calendar_dates.txt'].filter((name) => files[name]).join(', ') || 'none');

  await client.query('BEGIN');
  try {
    await client.query('TRUNCATE gtfs_stop_times, gtfs_trips, gtfs_calendar_dates, gtfs_calendar, gtfs_routes, gtfs_stops CASCADE');
    await importTable(client, 'gtfs_stops', files, ['stop_id','stop_code','stop_name','stop_desc','stop_lat','stop_lon','location_type','parent_station','wheelchair_boarding'], r => [r.stop_id,r.stop_code,r.stop_name,r.stop_desc,Number(r.stop_lat),Number(r.stop_lon),Number(r.location_type||0),r.parent_station,Number(r.wheelchair_boarding||0)], 'ON CONFLICT (stop_id) DO UPDATE SET stop_name=EXCLUDED.stop_name, stop_lat=EXCLUDED.stop_lat, stop_lon=EXCLUDED.stop_lon, stop_code=EXCLUDED.stop_code');
    await importTable(client, 'gtfs_routes', files, ['route_id','agency_id','route_short_name','route_long_name','route_desc','route_type','route_color','route_text_color'], r => [r.route_id,r.agency_id,r.route_short_name,r.route_long_name,r.route_desc,Number(r.route_type||3),r.route_color,r.route_text_color], 'ON CONFLICT (route_id) DO UPDATE SET route_short_name=EXCLUDED.route_short_name, route_long_name=EXCLUDED.route_long_name, route_type=EXCLUDED.route_type, route_color=EXCLUDED.route_color, route_text_color=EXCLUDED.route_text_color');
    await importTable(client, 'gtfs_trips', files, ['trip_id','route_id','service_id','trip_headsign','direction_id','block_id','shape_id'], r => [r.trip_id,r.route_id,r.service_id,r.trip_headsign,Number(r.direction_id||0),r.block_id,r.shape_id], 'ON CONFLICT (trip_id) DO UPDATE SET route_id=EXCLUDED.route_id, service_id=EXCLUDED.service_id, trip_headsign=EXCLUDED.trip_headsign');
    await importTable(client, 'gtfs_calendar', files, ['service_id','monday','tuesday','wednesday','thursday','friday','saturday','sunday','start_date','end_date'], r => [r.service_id,Number(r.monday),Number(r.tuesday),Number(r.wednesday),Number(r.thursday),Number(r.friday),Number(r.saturday),Number(r.sunday),r.start_date,r.end_date], 'ON CONFLICT (service_id) DO UPDATE SET start_date=EXCLUDED.start_date, end_date=EXCLUDED.end_date');
    await importTable(client, 'gtfs_calendar_dates', files, ['service_id','date','exception_type'], r => [r.service_id,r.date,Number(r.exception_type)], 'ON CONFLICT (service_id,date) DO UPDATE SET exception_type=EXCLUDED.exception_type');
    await importTable(client, 'gtfs_stop_times', files, ['trip_id','stop_sequence','stop_id','arrival_time','departure_time','pickup_type','drop_off_type'], r => [r.trip_id,Number(r.stop_sequence),r.stop_id,r.arrival_time,r.departure_time,Number(r.pickup_type||0),Number(r.drop_off_type||0)], 'ON CONFLICT (trip_id,stop_sequence) DO UPDATE SET arrival_time=EXCLUDED.arrival_time, departure_time=EXCLUDED.departure_time');
    await client.query(`INSERT INTO gtfs_import_meta(id,feed_url,imported_at,feed_version) VALUES(1,$1,NOW(),$2)
      ON CONFLICT(id) DO UPDATE SET feed_url=EXCLUDED.feed_url, imported_at=EXCLUDED.imported_at, feed_version=EXCLUDED.feed_version`, [FEED_URL, response.headers.get('last-modified')]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
  const stats = await client.query('SELECT (SELECT count(*) FROM gtfs_stops)::int AS stops, (SELECT count(*) FROM gtfs_routes)::int AS routes, (SELECT count(*) FROM gtfs_trips)::int AS trips, (SELECT count(*) FROM gtfs_stop_times)::int AS stop_times');
  console.log('GTFS import complete:', stats.rows[0]);
} finally {
  client.release();
  await pool.end();
}
