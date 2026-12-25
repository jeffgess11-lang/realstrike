import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// Minimal FileReader polyfill if GLTFLoader hits blob paths (not needed for direct ArrayBuffer)
if (typeof globalThis.self === 'undefined') {
  globalThis.self = globalThis;
}

export async function testLoadGlbInThree(glbPath) {
  const absPath = path.resolve(glbPath);
  assert.ok(fs.existsSync(absPath), `GLB file missing: ${absPath}`);

  const buf = fs.readFileSync(absPath);
  const arrayBuffer = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);

  const loader = new GLTFLoader();
  const gltf = await new Promise((resolve, reject) => {
    loader.parse(arrayBuffer, '', resolve, reject);
  });

  let meshCount = 0;
  let totalVertices = 0;
  const materialNames = new Set();

  gltf.scene.traverse((obj) => {
    if (obj.isMesh) {
      meshCount++;
      const pos = obj.geometry?.attributes?.position;
      if (pos) totalVertices += pos.count;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (m) materialNames.add(m.name || 'unnamed');
      }
    }
  });

  assert.ok(meshCount > 0, 'Three.js loaded 0 meshes from GLB');
  assert.ok(totalVertices > 0, 'Three.js loaded 0 vertices from GLB');

  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = new THREE.Vector3();
  box.getSize(size);
  assert.ok(size.length() > 0.5, 'Scene bounding box is unexpectedly tiny');

  return {
    path: absPath,
    meshCount,
    totalVertices,
    materialCount: materialNames.size,
    boundsMeters: {
      x: Number(size.x.toFixed(2)),
      y: Number(size.y.toFixed(2)),
      z: Number(size.z.toFixed(2)),
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]).endsWith('glb_loader.test.mjs')) {
  const target = process.argv[2] || 'blender/exports/sample_hometown_block_mobile.glb';
  testLoadGlbInThree(target)
    .then((report) => {
      console.log('THREE.JS GLB LOAD PASS:', JSON.stringify(report));
    })
    .catch((err) => {
      console.error('THREE.JS GLB LOAD FAIL:', err);
      process.exit(1);
    });
}
