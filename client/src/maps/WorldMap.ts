import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';
import { ARENA_BOXES, type MapId, MAPS } from '@realstrike/shared';

export interface ShootableTarget {
  mesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  respawnTimer: number;
  flashTimer: number;
  baseColor: number;
}

interface CollisionJson {
  boxes: Array<{ x: number; y: number; z: number; w: number; h: number; d: number }>;
}

export class WorldMap {
  public currentMapId: MapId | null = null;
  public readonly targets: ShootableTarget[] = [];
  public readonly targetMeshes: THREE.Object3D[] = [];

  private readonly mapGroup = new THREE.Group();
  private readonly targetGroup = new THREE.Group();
  private readonly staticBodies: RAPIER.RigidBody[] = [];
  private readonly gltfLoader = new GLTFLoader();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly world: RAPIER.World
  ) {
    this.scene.add(this.mapGroup);
    this.scene.add(this.targetGroup);
  }

  public async loadMap(mapId: MapId, useHighGlb = false): Promise<void> {
    if (this.currentMapId === mapId) return;
    this.clearCurrentMap();
    this.currentMapId = mapId;

    const def = MAPS[mapId];

    if (mapId === 'arena') {
      this.scene.background = new THREE.Color(0x141a24);
      this.scene.fog = new THREE.Fog(0x141a24, 25, 95);

      for (const box of ARENA_BOXES) {
        this.addStaticVisualBox(box.x, box.y, box.z, box.w, box.h, box.d, box.color);
      }

      const grid = new THREE.GridHelper(60, 60, 0x3b82f6, 0x263142);
      grid.position.y = 0.01;
      this.mapGroup.add(grid);

      this.spawnPracticeTargets([
        [-8, 1.4, -8],
        [-3, 1.4, -14],
        [0, 2.4, -10],
        [4, 1.4, -15],
        [9, 1.4, -9],
      ]);
      return;
    }

    // Outdoor hometown GLB map (e.g. Monroe: 108 W Elm & St. Mary's Park)
    this.scene.background = new THREE.Color(0x88b6e0);
    this.scene.fog = new THREE.Fog(0x9ec4e6, 95, 340);

    // Solid ground collider covering the playable block
    this.addPhysicsBox(0, -0.5, 0, 500, 1.0, 500);

    // Invisible playable boundary walls so players stay inside the playable block & park
    const b = def.bounds;
    const bw = b.maxX - b.minX;
    const bd = b.maxZ - b.minZ;
    const cx = (b.minX + b.maxX) * 0.5;
    const cz = (b.minZ + b.maxZ) * 0.5;
    this.addPhysicsBox(cx, 6, b.minZ - 1, bw + 4, 12, 2);
    this.addPhysicsBox(cx, 6, b.maxZ + 1, bw + 4, 12, 2);
    this.addPhysicsBox(b.minX - 1, 6, cz, 2, 12, bd + 4);
    this.addPhysicsBox(b.maxX + 1, 6, cz, 2, 12, bd + 4);

    // Load mobile or high-detail GLB based on Graphics Preset
    const glbUrl = useHighGlb && def.glbHighUrl ? def.glbHighUrl : def.glbMobileUrl;
    if (glbUrl) {
      const gltf = await this.gltfLoader.loadAsync(glbUrl);
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.frustumCulled = true;
          mesh.castShadow = useHighGlb;
          mesh.receiveShadow = useHighGlb;
        }
      });
      this.mapGroup.add(gltf.scene);
    }

    // Load building collision boxes for Rapier physics
    if (def.collisionUrl) {
      try {
        const res = await fetch(def.collisionUrl);
        if (res.ok) {
          const data = (await res.json()) as CollisionJson;
          for (const box of data.boxes) {
            this.addPhysicsBox(box.x, box.y, box.z, box.w, box.h, box.d);
          }
        }
      } catch (err) {
        console.warn('[WorldMap] Failed loading collision JSON:', err);
      }
    }

    // Practice targets placed along West Elm Ave & St. Mary's Park for solo practice
    this.spawnPracticeTargets([
      [-10, 1.2, 65],
      [12, 1.2, 68],
      [-24, 1.2, 84],
      [20, 1.2, 88],
      [0, 1.2, 78],
    ]);
  }

  public setTargetsEnabled(enabled: boolean): void {
    this.targetGroup.visible = enabled;
  }

  public damageTarget(mesh: THREE.Object3D, amount: number): boolean {
    const target = mesh.userData.targetRef as ShootableTarget | undefined;
    if (!target || target.hp <= 0) return false;

    target.hp -= amount;
    target.flashTimer = 0.08;
    (target.mesh.material as THREE.MeshLambertMaterial).color.setHex(0xffffff);

    if (target.hp <= 0) {
      target.mesh.visible = false;
      target.respawnTimer = 2.0;
      return true;
    }
    return false;
  }

  public update(dt: number): void {
    for (const t of this.targets) {
      if (t.flashTimer > 0) {
        t.flashTimer -= dt;
        if (t.flashTimer <= 0 && t.hp > 0) {
          (t.mesh.material as THREE.MeshLambertMaterial).color.setHex(t.baseColor);
        }
      }
      if (t.hp <= 0) {
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          t.hp = t.maxHp;
          t.mesh.visible = true;
          (t.mesh.material as THREE.MeshLambertMaterial).color.setHex(t.baseColor);
        }
      }
    }
  }

  private clearCurrentMap(): void {
    for (const body of this.staticBodies) {
      this.world.removeRigidBody(body);
    }
    this.staticBodies.length = 0;

    this.disposeGroup(this.mapGroup);
    this.disposeGroup(this.targetGroup);
    this.targets.length = 0;
    this.targetMeshes.length = 0;
  }

  private disposeGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          m.dispose();
        }
      }
    });
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  private addPhysicsBox(x: number, y: number, z: number, w: number, h: number, d: number): void {
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z)
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), body);
    this.staticBodies.push(body);
  }

  private addStaticVisualBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number
  ): void {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(w, h, d),
      new THREE.MeshLambertMaterial({ color })
    );
    mesh.position.set(x, y, z);
    this.mapGroup.add(mesh);
    this.addPhysicsBox(x, y, z, w, h, d);
  }

  private spawnPracticeTargets(coords: Array<[number, number, number]>): void {
    for (const [x, y, z] of coords) {
      const baseColor = 0xef4444;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 1.8, 0.4),
        new THREE.MeshLambertMaterial({ color: baseColor })
      );
      mesh.position.set(x, y, z);
      this.targetGroup.add(mesh);

      const target: ShootableTarget = {
        mesh,
        hp: 100,
        maxHp: 100,
        respawnTimer: 0,
        flashTimer: 0,
        baseColor,
      };
      mesh.userData.targetRef = target;
      this.targets.push(target);
      this.targetMeshes.push(mesh);
    }
  }
}
