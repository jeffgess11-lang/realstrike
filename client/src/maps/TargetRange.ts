import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { ARENA_BOXES } from '@realstrike/shared';

export interface ShootableTarget {
  mesh: THREE.Mesh;
  hp: number;
  maxHp: number;
  respawnTimer: number;
  flashTimer: number;
  baseColor: number;
}

export class TargetRange {
  public readonly targets: ShootableTarget[] = [];
  public readonly targetMeshes: THREE.Object3D[] = [];
  private readonly targetGroup = new THREE.Group();

  constructor(
    private readonly scene: THREE.Scene,
    private readonly world: RAPIER.World
  ) {
    this.buildEnvironment();
    this.scene.add(this.targetGroup);
    this.spawnTargets();
  }

  private addStaticBox(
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
    this.scene.add(mesh);

    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(x, y, z)
    );
    this.world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, d / 2), body);
  }

  private buildEnvironment(): void {
    for (const box of ARENA_BOXES) {
      this.addStaticBox(box.x, box.y, box.z, box.w, box.h, box.d, box.color);
    }

    const grid = new THREE.GridHelper(60, 60, 0x3b82f6, 0x263142);
    grid.position.y = 0.01;
    this.scene.add(grid);
  }

  private spawnTargets(): void {
    const coords = [
      [-8, 1.4, -8],
      [-3, 1.4, -14],
      [0, 2.4, -10],
      [4, 1.4, -15],
      [9, 1.4, -9],
    ];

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
}
