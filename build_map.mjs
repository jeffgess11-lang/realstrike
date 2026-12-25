/**
 * REALSTRIKE - build_map
 * Complete automated pipeline:
 *   (Optional Overpass OSM fetch -> GeoJSON) -> Blender headless -> .blend + .glb + collision -> Three.js validation
 *
 * Usage:
 *   node build_map.mjs --name sample_hometown_block --geojson blender/osm_cache/sample_hometown_block.geojson --profile mobile
 *   node build_map.mjs --name downtown_block --bbox 40.7480,-73.9860,40.7492,-73.9845 --profile mobile
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBlenderExecutable } from './setup_check.mjs';
import { fetchAndCacheOsm } from './blender/scripts/osm_fetch.mjs';
import { testLoadGlbInThree } from './tests/glb_loader.test.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = {
    name: 'sample_hometown_block',
    profile: 'mobile',
    geojson: '',
    bbox: '',
    forceOsm: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--name' && argv[i + 1]) args.name = argv[++i];
    else if (a === '--profile' && argv[i + 1]) args.profile = argv[++i];
    else if (a === '--geojson' && argv[i + 1]) args.geojson = argv[++i];
    else if (a === '--bbox' && argv[i + 1]) args.bbox = argv[++i];
    else if (a === '--force-osm') args.forceOsm = true;
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const blender = findBlenderExecutable();
  if (!blender) {
    console.error('ERROR: Blender executable not found. Run setup_check first.');
    process.exit(1);
  }

  let geojsonPath = args.geojson
    ? path.resolve(ROOT, args.geojson)
    : path.join(ROOT, 'blender', 'osm_cache', `${args.name}.geojson`);

  if (args.bbox) {
    const osmResult = await fetchAndCacheOsm(args.bbox, args.name, args.forceOsm);
    geojsonPath = osmResult.geojsonPath;
  }

  if (!fs.existsSync(geojsonPath)) {
    console.error(`ERROR: GeoJSON file not found: ${geojsonPath}`);
    process.exit(1);
  }

  const genScript = path.join(ROOT, 'blender', 'scripts', 'generate_map.py');
  console.log(`[build_map] Running Blender (${blender.version}) on ${args.name} [${args.profile}]...`);

  const res = spawnSync(
    blender.cmd,
    [
      '--background',
      '--python',
      genScript,
      '--',
      '--geojson',
      geojsonPath,
      '--name',
      args.name,
      '--profile',
      args.profile,
    ],
    { encoding: 'utf-8' }
  );

  if (res.status !== 0) {
    console.error('[build_map] Blender failed:\n', res.stdout, res.stderr);
    process.exit(1);
  }

  const glbPath = path.join(
    ROOT,
    'blender',
    'exports',
    `${args.name}_${args.profile}.glb`
  );
  const threeReport = await testLoadGlbInThree(glbPath);

  // Copy game-ready GLB to client/public/maps/ so the browser client can load it directly
  const publicMapsDir = path.join(ROOT, 'client', 'public', 'maps');
  fs.mkdirSync(publicMapsDir, { recursive: true });
  const publicGlb = path.join(publicMapsDir, `${args.name}_${args.profile}.glb`);
  fs.copyFileSync(glbPath, publicGlb);

  console.log('[build_map] SUCCESS!');
  console.log('  GLB:', glbPath);
  console.log('  Client public GLB:', publicGlb);
  console.log('  Three.js validation:', JSON.stringify(threeReport));
}

main().catch((err) => {
  console.error('BUILD_MAP FAILED:', err);
  process.exit(1);
});
