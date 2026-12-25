import * as THREE from 'three';
import type { ObjectiveSnapshot } from '../multiplayer/NetworkClient.ts';

interface ObjectiveVisualNode {
  group: THREE.Group;
  ringMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshBasicMaterial;
}

export class ObjectiveVisuals {
  private readonly root = new THREE.Group();
  private readonly nodes = new Map<string, ObjectiveVisualNode>();

  constructor(scene: THREE.Scene) {
    scene.add(this.root);
  }

  public sync(objectives: ObjectiveSnapshot[], mode: string, bombSite: string): void {
    const activeIds = new Set(objectives.map((o) => o.id));
    for (const [id, node] of this.nodes) {
      if (!activeIds.has(id)) {
        this.root.remove(node.group);
        this.nodes.delete(id);
      }
    }

    for (const obj of objectives) {
      let node = this.nodes.get(obj.id);
      if (!node) {
        node = this.createMarker(obj);
        this.nodes.set(obj.id, node);
        this.root.add(node.group);
      }

      node.group.position.set(obj.x, obj.y, obj.z);

      let hex = 0xe2e8f0; // neutral
      if (mode === 'snd') {
        hex = bombSite === obj.id ? 0xef4444 : 0xfacc15;
      } else if (obj.contested) {
        hex = 0xfacc15;
      } else if (obj.ownerTeam === 1) {
        hex = 0x3b82f6;
      } else if (obj.ownerTeam === 2) {
        hex = 0xef4444;
      }

      node.ringMat.color.setHex(hex);
      node.beaconMat.color.setHex(hex);
    }
  }

  public clear(): void {
    for (const node of this.nodes.values()) {
      this.root.remove(node.group);
    }
    this.nodes.clear();
  }

  private createMarker(obj: ObjectiveSnapshot): ObjectiveVisualNode {
    const group = new THREE.Group();

    const ringGeo = new THREE.RingGeometry(obj.radius - 0.35, obj.radius, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.08;
    group.add(ring);

    const beaconGeo = new THREE.CylinderGeometry(0.18, 0.18, 6.5, 8);
    const beaconMat = new THREE.MeshBasicMaterial({
      color: 0xe2e8f0,
      transparent: true,
      opacity: 0.42,
    });
    const beacon = new THREE.Mesh(beaconGeo, beaconMat);
    beacon.position.y = 3.25;
    group.add(beacon);

    // Floating letter badge (A / B / C)
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.arc(64, 64, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(obj.id, 64, 68);

    const tex = new THREE.CanvasTexture(canvas);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false }));
    sprite.position.set(0, 7.2, 0);
    sprite.scale.set(2.2, 2.2, 1);
    group.add(sprite);

    return { group, ringMat, beaconMat };
  }
}
