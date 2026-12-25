/**
 * REALSTRIKE - setup_check
 * Verifies Blender, headless Python, GLB export, OSM/GeoJSON pipeline, and Three.js GLB loading.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { testLoadGlbInThree } from './tests/glb_loader.test.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));

export function findBlenderExecutable() {
  const candidates = [
    process.env.BLENDER_PATH,
    'D:\\Blender\\blender.exe',
    'blender',
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'blender.exe'),
  ].filter(Boolean);

  for (const cmd of candidates) {
    const res = spawnSync(cmd, ['--version'], { encoding: 'utf-8' });
    if (res.status === 0 && res.stdout.includes('Blender')) {
      return { cmd, version: res.stdout.trim().split('\n')[0] };
    }
  }

  // Search Program Files / LocalAppData Blender Foundation folders
  const roots = [
    'C:\\Program Files\\Blender Foundation',
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Blender Foundation'),
  ];
  for (const dir of roots) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir)) {
      const exe = path.join(dir, entry, 'blender.exe');
      if (fs.existsSync(exe)) {
        const res = spawnSync(exe, ['--version'], { encoding: 'utf-8' });
        if (res.status === 0) {
          return { cmd: exe, version: res.stdout.trim().split('\n')[0] };
        }
      }
    }
  }
  return null;
}

async function main() {
  console.log('=== REALSTRIKE 3D Map Environment Setup Check ===');

  const blender = findBlenderExecutable();
  if (!blender) {
    console.error('FAIL: Blender executable not found.');
    process.exit(1);
  }
  console.log(`[1/5] Blender found: ${blender.version} (${blender.cmd})`);

  // Run Blender headless test script
  const testScript = path.join(ROOT, 'blender', 'scripts', 'test_blender.py');
  const bRes = spawnSync(blender.cmd, ['--background', '--python', testScript], {
    encoding: 'utf-8',
  });
  if (bRes.status !== 0 || !bRes.stdout.includes('SUCCESS:')) {
    console.error('FAIL: Blender headless GLB test failed:\n', bRes.stdout, bRes.stderr);
    process.exit(1);
  }
  console.log('[2/5] Blender headless + Python + GLB export: OK');

  // Verify Three.js can load the test cube GLB
  const cubeGlb = path.join(ROOT, 'blender', 'exports', 'test_cube.glb');
  const cubeReport = await testLoadGlbInThree(cubeGlb);
  console.log(`[3/5] Three.js GLB loader verified test_cube.glb (${cubeReport.meshCount} mesh, ${cubeReport.totalVertices} verts)`);

  // Verify sample GeoJSON exists & parses
  const sampleGeo = path.join(ROOT, 'blender', 'osm_cache', 'sample_hometown_block.geojson');
  const geo = JSON.parse(fs.readFileSync(sampleGeo, 'utf-8'));
  if (!geo.features || geo.features.length < 3) {
    console.error('FAIL: Sample GeoJSON invalid');
    process.exit(1);
  }
  console.log(`[4/5] GeoJSON pipeline & attribution ready (${geo.features.length} sample features)`);

  // Check if sample map GLB exists and loads in Three.js
  const sampleGlb = path.join(ROOT, 'blender', 'exports', 'sample_hometown_block_mobile.glb');
  if (fs.existsSync(sampleGlb)) {
    const mapReport = await testLoadGlbInThree(sampleGlb);
    console.log(`[5/5] Sample hometown map GLB verified in Three.js (${mapReport.meshCount} meshes, ${mapReport.totalVertices} verts)`);
  } else {
    console.log('[5/5] Sample hometown map GLB not built yet (run build_map to generate).');
  }

  console.log('SETUP_CHECK: ALL CHECKS PASSED');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error('SETUP_CHECK FAILED:', err);
    process.exit(1);
  });
}
