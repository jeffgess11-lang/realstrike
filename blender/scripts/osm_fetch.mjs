/**
 * OpenStreetMap Overpass -> Cached Raw OSM + GeoJSON Converter for REALSTRIKE.
 * - Caches raw Overpass responses locally to avoid overloading public Overpass servers.
 * - Converts OSM ways/nodes into GeoJSON with ODbL attribution metadata.
 * - Never scrapes Google Street View or protected imagery.
 *
 * Usage:
 *   node blender/scripts/osm_fetch.mjs --bbox south,west,north,east --name my_map
 *   node blender/scripts/osm_fetch.mjs --live-test
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CACHE_DIR = path.resolve(__dirname, '..', 'osm_cache');
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--bbox' && argv[i + 1]) args.bbox = argv[++i];
    else if (a === '--name' && argv[i + 1]) args.name = argv[++i];
    else if (a === '--force') args.force = true;
    else if (a === '--live-test') args.liveTest = true;
  }
  return args;
}

export function osmJsonToGeoJson(osmData) {
  const nodes = new Map();
  for (const el of osmData.elements || []) {
    if (el.type === 'node') {
      nodes.set(el.id, [el.lon, el.lat]);
    }
  }

  const features = [];
  for (const el of osmData.elements || []) {
    if (el.type !== 'way' || !Array.isArray(el.nodes) || !el.tags) continue;
    const coords = el.nodes.map((id) => nodes.get(id)).filter(Boolean);
    if (coords.length < 2) continue;

    const isClosed =
      coords.length >= 4 &&
      el.nodes[0] === el.nodes[el.nodes.length - 1];
    const tags = el.tags;
    const isAreaTag =
      Boolean(tags.building) ||
      tags.amenity === 'parking' ||
      Boolean(tags.leisure) ||
      Boolean(tags.landuse) ||
      tags.natural === 'water';

    const geometry =
      isClosed && isAreaTag
        ? { type: 'Polygon', coordinates: [coords] }
        : { type: 'LineString', coordinates: coords };

    features.push({
      type: 'Feature',
      id: `way/${el.id}`,
      properties: { osm_id: el.id, ...tags },
      geometry,
    });
  }

  return {
    type: 'FeatureCollection',
    attribution: '© OpenStreetMap contributors (ODbL - https://www.openstreetmap.org/copyright)',
    features,
  };
}

export async function fetchAndCacheOsm(bboxStr, name, force = false) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const rawPath = path.join(CACHE_DIR, `${name}_raw.json`);
  const geojsonPath = path.join(CACHE_DIR, `${name}.geojson`);

  let osmData;
  if (!force && fs.existsSync(rawPath)) {
    osmData = JSON.parse(fs.readFileSync(rawPath, 'utf-8'));
    console.log(`[OSM] Using cached Overpass data: ${rawPath}`);
  } else {
    const query = `
[out:json][timeout:25];
(
  way["building"](${bboxStr});
  way["highway"](${bboxStr});
  way["amenity"="parking"](${bboxStr});
  way["leisure"~"park|pitch|garden|playground"](${bboxStr});
  way["landuse"~"grass|recreation_ground|meadow"](${bboxStr});
  way["natural"="water"](${bboxStr});
  way["waterway"~"river|stream|canal|weir"](${bboxStr});
);
(._;>;);
out body;
`.trim();

    const res = await fetch(OVERPASS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'User-Agent': 'REALSTRIKE-MapPipeline/0.1 (local development)',
      },
      body: `data=${encodeURIComponent(query)}`,
    });

    if (!res.ok) {
      throw new Error(`Overpass API returned HTTP ${res.status}`);
    }
    osmData = await res.json();
    fs.writeFileSync(rawPath, JSON.stringify(osmData, null, 2), 'utf-8');
    console.log(`[OSM] Cached raw Overpass response to ${rawPath}`);
  }

  const geojson = osmJsonToGeoJson(osmData);
  fs.writeFileSync(geojsonPath, JSON.stringify(geojson, null, 2), 'utf-8');
  console.log(
    `[OSM] Wrote ${geojson.features.length} GeoJSON features to ${geojsonPath}`
  );
  return { rawPath, geojsonPath, featureCount: geojson.features.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (args.liveTest) {
    // Small non-sensitive ~150m test box
    fetchAndCacheOsm('40.7480,-73.9860,40.7492,-73.9845', 'osm_live_test', Boolean(args.force))
      .then((res) => {
        console.log('OSM LIVE TEST PASS:', JSON.stringify(res));
      })
      .catch((err) => {
        console.error('OSM LIVE TEST ERROR:', err.message);
        process.exit(1);
      });
  } else if (args.bbox && args.name) {
    fetchAndCacheOsm(args.bbox, args.name, Boolean(args.force)).catch((err) => {
      console.error(err);
      process.exit(1);
    });
  } else {
    console.log('Usage: node blender/scripts/osm_fetch.mjs --bbox south,west,north,east --name map_name');
  }
}
