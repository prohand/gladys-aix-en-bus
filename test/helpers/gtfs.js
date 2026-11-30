// A tiny GTFS network, zipped in memory: the tests never touch the network.
//
// Rotonde (station S-roto, boarding points 100 and 101, stop code "roto")
// Gare Routière (station S-gare, boarding point 200)
// Zola, centre (boarding point 300, no parent station)
//
// Line 4, direction 0 (→ Pôle d'Activités), weekdays:
//   T1   Rotonde 08:00 → Gare 08:10 → Zola 08:20
//   T5   Rotonde 12:00 (no boarding) → Gare 12:10 → Zola 12:20
//   T2   Rotonde 23:50 → Gare 24:05 → Zola 24:15 (past midnight)
// Line 4, direction 1 (→ Val Saint André), weekdays:
//   T3   Zola 07:00 → Gare 07:10 → Rotonde 07:20 (terminus: no departure there)
// Line 08SP, direction 0 (→ Margueride), Sundays and Christmas day:
//   T4   Rotonde 10:00 → Gare 10:30
// No weekday service on Christmas day.

import { crc32, deflateRawSync } from 'node:zlib';

export const FIXTURE_FILES = {
  'agency.txt': [
    'agency_id,agency_name,agency_url,agency_timezone',
    'AIX,Aix lebus,https://www.aixenbus.fr/fr/,Europe/Paris',
  ],
  'feed_info.txt': [
    'feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date,feed_version',
    'Mecatran,https://www.mecatran.com/,fr,20261101,20270630,T1',
  ],
  'routes.txt': [
    'route_id,agency_id,route_short_name,route_long_name,route_type,route_color,direction0_name,direction1_name',
    "R4,AIX,4,VAL SAINT-ANDRÉ<>PÔLE D'ACTIVITÉS,3,0095DB,Pôle d'Activités,Val Saint André",
    'R08SP,AIX,08SP,MARGUERIDE<>ARC DE MEYRAN,3,E30613,Margueride,ADM Zola 03',
  ],
  'stops.txt': [
    'stop_id,stop_code,stop_name,stop_lat,stop_lon,location_type,parent_station',
    'S-roto,,Rotonde,43.5255,5.4446,1,',
    '100,roto,Rotonde,43.5256,5.4449,0,S-roto',
    '101,roto,Rotonde,43.5252,5.4443,0,S-roto',
    'S-gare,,Gare Routière,43.5200,5.4400,1,',
    '200,grou,Gare Routière,43.5201,5.4401,0,S-gare',
    '300,,"Zola, centre",43.5117,5.4617,0,',
  ],
  'trips.txt': [
    'route_id,service_id,trip_id,trip_headsign,direction_id',
    "R4,WEEK,T1,Pôle d'Activités,0",
    "R4,WEEK,T2,Pôle d'Activités,0",
    'R4,WEEK,T3,Val Saint André,1',
    'R08SP,SUN,T4,Margueride,0',
    "R4,WEEK,T5,Pôle d'Activités,0",
  ],
  'stop_times.txt': [
    'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type',
    'T1,08:00:00,08:00:00,100,1,0',
    'T1,08:10:00,08:10:00,200,2,0',
    'T1,08:20:00,08:20:00,300,3,0',
    'T2,23:50:00,23:50:00,100,1,0',
    'T2,24:05:00,24:05:00,200,2,0',
    'T2,24:15:00,24:15:00,300,3,0',
    'T3,07:00:00,07:00:00,300,1,0',
    'T3,07:10:00,07:10:00,200,2,0',
    'T3,07:20:00,07:20:00,100,3,0',
    'T4,10:00:00,10:00:00,101,1,0',
    'T4,10:30:00,10:30:00,200,2,0',
    'T5,12:00:00,12:00:00,100,1,1',
    'T5,12:10:00,12:10:00,200,2,0',
    'T5,12:20:00,12:20:00,300,3,0',
  ],
  'calendar.txt': [
    'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
    'WEEK,1,1,1,1,1,0,0,20261101,20270630',
    'SUN,0,0,0,0,0,0,1,20261101,20270630',
  ],
  'calendar_dates.txt': ['service_id,date,exception_type', 'WEEK,20261225,2', 'SUN,20261225,1'],
  // Not read by the timetable: skipped when the archive is opened.
  'shapes.txt': ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', 'SH1,43.5,5.4,1'],
};

/**
 * Build a ZIP archive (deflated entries) from `{ name: lines[] | string }`.
 */
export function zip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = Buffer.from(Array.isArray(content) ? `${content.join('\r\n')}\r\n` : content);
    const compressed = deflateRawSync(data);
    const nameBytes = Buffer.from(name);
    const checksum = crc32(data);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    locals.push(local, nameBytes, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(8, 10);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(compressed.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBytes);

    offset += local.length + nameBytes.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, centralDirectory, end]);
}

export const fixtureArchive = (overrides = {}) => zip({ ...FIXTURE_FILES, ...overrides });

// Tuesday 1 December 2026, Paris time (UTC+1 in winter).
export const paris = (date, time) => new Date(`${date}T${time}+01:00`).getTime();
export const TUESDAY = '2026-12-01';
export const SUNDAY = '2026-12-06';
export const CHRISTMAS = '2026-12-25';

/**
 * A fetch stand-in serving the fixture archive, recording the requests.
 */
export function fakeFetch(archive = fixtureArchive(), { etag = '"v1"' } = {}) {
  const calls = [];
  const fetch = async (url, options = {}) => {
    calls.push({ url, options });
    if (options.headers?.['If-None-Match'] === etag) {
      return new Response(null, { status: 304 });
    }
    return new Response(archive, { status: 200, headers: { etag } });
  };
  fetch.calls = calls;
  return fetch;
}
