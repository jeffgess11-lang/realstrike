import * as THREE from 'three';
import { type MapId, MAPS, type Vec3 } from '@realstrike/shared';

export type SoloMode = 'practice' | 'bots' | 'zombies';

export interface OfflineEntity {
  id: string;
  name: string;
  isZombie: boolean;
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  muzzleMesh?: THREE.Mesh;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
  attackCooldown: number;
  muzzleTimer: number;
  flashTimer: number;
  strafeDir: number;
  strafeTimer: number;
  speed: number;
}

export interface OfflineBotCallbacks {
  onPlayerDamaged: (damage: number) => void;
  onBotEliminated: (name: string, isHeadshot: boolean, isZombie: boolean) => void;
  onWaveCleared: (newWave: number) => void;
}

const BOT_NAMES = ['BOT-Viper', 'BOT-Ghost', 'BOT-Titan', 'BOT-Reaper', 'BOT-Falcon', 'BOT-Nomad'];

export class OfflineBotManager {
  public mode: SoloMode = 'practice';
  public wave = 1;
  public soloKills = 0;
  public readonly entities: OfflineEntity[] = [];
  public readonly hitMeshes: THREE.Object3D[] = [];

  private readonly root = new THREE.Group();
  private mapId: MapId = 'monroe_108_w_elm';
  private waveTransitionTimer = 0;

  constructor(
    scene: THREE.Scene,
    private readonly callbacks: OfflineBotCallbacks
  ) {
    scene.add(this.root);
  }

  public start(mode: SoloMode, mapId: MapId): void {
    this.stop();
    this.mode = mode;
    this.mapId = mapId;
    this.wave = 1;
    this.soloKills = 0;
    this.waveTransitionTimer = 0;

    if (mode === 'bots') {
      this.spawnBotSquad(5);
    } else if (mode === 'zombies') {
      this.spawnZombieWave(1);
    }
  }

  public stop(): void {
    for (const ent of this.entities) {
      this.root.remove(ent.root);
    }
    this.entities.length = 0;
    this.hitMeshes.length = 0;
    this.mode = 'practice';
  }

  public getAliveCount(): number {
    let n = 0;
    for (const e of this.entities) if (e.alive) n++;
    return n;
  }

  public damageMesh(
    mesh: THREE.Object3D,
    baseDamage: number,
    headshotMult: number
  ): { hit: boolean; isHeadshot: boolean; eliminated: boolean; name: string } {
    const ent = mesh.userData.botRef as OfflineEntity | undefined;
    if (!ent || !ent.alive) {
      return { hit: false, isHeadshot: false, eliminated: false, name: '' };
    }

    const isHeadshot = Boolean(mesh.userData.isHead);
    const dmg = Math.round(isHeadshot ? baseDamage * headshotMult : baseDamage);
    ent.hp = Math.max(0, ent.hp - dmg);
    ent.flashTimer = 0.08;
    (ent.bodyMesh.material as THREE.MeshLambertMaterial).color.setHex(0xffffff);

    if (ent.hp <= 0) {
      ent.alive = false;
      ent.root.visible = false;
      this.soloKills++;
      if (!ent.isZombie) {
        ent.respawnTimer = 3.5;
      }
      this.callbacks.onBotEliminated(ent.name, isHeadshot, ent.isZombie);
      return { hit: true, isHeadshot, eliminated: true, name: ent.name };
    }

    return { hit: true, isHeadshot, eliminated: false, name: ent.name };
  }

  public update(dt: number, playerPos: Vec3, playerAlive: boolean): void {
    if (this.mode === 'practice') return;

    const bounds = MAPS[this.mapId].bounds;

    if (this.mode === 'zombies') {
      if (this.getAliveCount() === 0) {
        this.waveTransitionTimer += dt;
        if (this.waveTransitionTimer >= 2.8) {
          this.waveTransitionTimer = 0;
          this.wave++;
          this.spawnZombieWave(this.wave);
          this.callbacks.onWaveCleared(this.wave);
        }
        return;
      }
    }

    for (const ent of this.entities) {
      if (ent.flashTimer > 0) {
        ent.flashTimer -= dt;
        if (ent.flashTimer <= 0 && ent.alive) {
          (ent.bodyMesh.material as THREE.MeshLambertMaterial).color.setHex(
            ent.isZombie ? 0x365314 : 0xdc2626
          );
        }
      }

      if (ent.muzzleTimer > 0 && ent.muzzleMesh) {
        ent.muzzleTimer -= dt;
        if (ent.muzzleTimer <= 0) ent.muzzleMesh.visible = false;
      }

      if (!ent.alive) {
        if (!ent.isZombie) {
          ent.respawnTimer -= dt;
          if (ent.respawnTimer <= 0) {
            this.respawnEntity(ent, playerPos);
          }
        }
        continue;
      }

      if (!playerAlive) continue;

      const pos = ent.root.position;
      const dx = playerPos.x - pos.x;
      const dz = playerPos.z - pos.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const dirX = dx / dist;
      const dirZ = dz / dist;

      // Face player
      ent.root.rotation.y = Math.atan2(dx, dz) + Math.PI;

      if (ent.isZombie) {
        // Zombies sprint directly toward player and melee swipe up close
        if (dist > 1.75) {
          pos.x += dirX * ent.speed * dt;
          pos.z += dirZ * ent.speed * dt;
        }
        ent.attackCooldown -= dt;
        if (dist <= 2.25 && ent.attackCooldown <= 0) {
          ent.attackCooldown = 0.95;
          this.callbacks.onPlayerDamaged(18);
        }
      } else {
        // Tactical AI bot: approach to ~18m, strafe, and fire bursts
        ent.strafeTimer -= dt;
        if (ent.strafeTimer <= 0) {
          ent.strafeTimer = 1.2 + Math.random() * 1.4;
          ent.strafeDir = Math.random() < 0.5 ? -1 : 1;
        }
        const perpX = -dirZ * ent.strafeDir;
        const perpZ = dirX * ent.strafeDir;

        let moveX = perpX * 0.65;
        let moveZ = perpZ * 0.65;
        if (dist > 22) {
          moveX += dirX * 0.85;
          moveZ += dirZ * 0.85;
        } else if (dist < 10) {
          moveX -= dirX * 0.6;
          moveZ -= dirZ * 0.6;
        }
        const mLen = Math.hypot(moveX, moveZ) || 1;
        pos.x += (moveX / mLen) * ent.speed * dt;
        pos.z += (moveZ / mLen) * ent.speed * dt;

        ent.attackCooldown -= dt;
        if (dist <= 42 && ent.attackCooldown <= 0) {
          ent.attackCooldown = 0.65 + Math.random() * 0.55;
          if (ent.muzzleMesh) {
            ent.muzzleMesh.visible = true;
            ent.muzzleTimer = 0.06;
          }
          // Distance-scaled hit probability so bots feel fair and responsive
          const hitChance = Math.max(0.15, 0.45 - dist * 0.007);
          if (Math.random() < hitChance) {
            this.callbacks.onPlayerDamaged(11);
          }
        }
      }

      // Clamp to playable map bounds
      pos.x = Math.max(bounds.minX + 2, Math.min(bounds.maxX - 2, pos.x));
      pos.z = Math.max(bounds.minZ + 2, Math.min(bounds.maxZ - 2, pos.z));
    }
  }

  private pickSpawnFarFrom(playerPos: Vec3, idx: number): Vec3 {
    const spawns = MAPS[this.mapId].spawns;
    const sorted = [...spawns].sort(
      (a, b) =>
        Math.hypot(b.x - playerPos.x, b.z - playerPos.z) -
        Math.hypot(a.x - playerPos.x, a.z - playerPos.z)
    );
    const chosen = sorted[idx % Math.min(4, sorted.length)] ?? spawns[0];
    return {
      x: chosen.x + (Math.random() - 0.5) * 6,
      y: 1.05,
      z: chosen.z + (Math.random() - 0.5) * 6,
    };
  }

  private respawnEntity(ent: OfflineEntity, playerPos: Vec3): void {
    const sp = this.pickSpawnFarFrom(playerPos, Math.floor(Math.random() * 4));
    ent.root.position.set(sp.x, sp.y, sp.z);
    ent.hp = ent.maxHp;
    ent.alive = true;
    ent.root.visible = true;
    (ent.bodyMesh.material as THREE.MeshLambertMaterial).color.setHex(
      ent.isZombie ? 0x365314 : 0xdc2626
    );
  }

  private spawnBotSquad(count: number): void {
    const spawns = MAPS[this.mapId].spawns;
    for (let i = 0; i < count; i++) {
      const sp = spawns[(i + 1) % spawns.length];
      const ent = this.createEntity(
        `bot_${i}`,
        BOT_NAMES[i % BOT_NAMES.length],
        false,
        { x: sp.x + (i - 2) * 1.5, y: 1.05, z: sp.z },
        100,
        4.6
      );
      this.entities.push(ent);
    }
  }

  private spawnZombieWave(waveNum: number): void {
    for (const ent of this.entities) {
      this.root.remove(ent.root);
    }
    this.entities.length = 0;
    this.hitMeshes.length = 0;

    const count = Math.min(18, 5 + waveNum * 2);
    const maxHp = 75 + (waveNum - 1) * 18;
    const speed = Math.min(7.8, 3.8 + (waveNum - 1) * 0.45);
    const spawns = MAPS[this.mapId].spawns;

    for (let i = 0; i < count; i++) {
      const sp = spawns[(i + 1) % spawns.length];
      const ent = this.createEntity(
        `zomb_${waveNum}_${i}`,
        `Infected #${i + 1}`,
        true,
        {
          x: sp.x + (Math.random() - 0.5) * 10,
          y: 1.05,
          z: sp.z + (Math.random() - 0.5) * 10,
        },
        maxHp,
        speed + (Math.random() - 0.5) * 0.6
      );
      this.entities.push(ent);
    }
  }

  private createEntity(
    id: string,
    name: string,
    isZombie: boolean,
    pos: Vec3,
    maxHp: number,
    speed: number
  ): OfflineEntity {
    const group = new THREE.Group();
    group.position.set(pos.x, pos.y, pos.z);

    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.74, 1.18, 0.44),
      new THREE.MeshLambertMaterial({ color: isZombie ? 0x365314 : 0xdc2626 })
    );
    bodyMesh.position.y = -0.15;
    group.add(bodyMesh);

    const headMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.44, 0.44),
      new THREE.MeshLambertMaterial({ color: isZombie ? 0x65a30d : 0xf1c27d })
    );
    headMesh.position.y = 0.72;
    group.add(headMesh);

    let muzzleMesh: THREE.Mesh | undefined;
    if (isZombie) {
      // Glowing red eyes + outstretched zombie arms
      const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2222 });
      const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), eyeMat);
      eyeL.position.set(-0.1, 0.76, -0.22);
      const eyeR = eyeL.clone();
      eyeR.position.x = 0.1;
      group.add(eyeL, eyeR);

      const armMat = new THREE.MeshLambertMaterial({ color: 0x4d7c0f });
      const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.65), armMat);
      armL.position.set(-0.46, 0.25, -0.35);
      const armR = armL.clone();
      armR.position.x = 0.46;
      group.add(armL, armR);
    } else {
      const gun = new THREE.Mesh(
        new THREE.BoxGeometry(0.1, 0.12, 0.65),
        new THREE.MeshLambertMaterial({ color: 0x1e293b })
      );
      gun.position.set(0.32, 0.2, -0.35);
      group.add(gun);

      muzzleMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.1, 6, 6),
        new THREE.MeshBasicMaterial({ color: 0xfacc15 })
      );
      muzzleMesh.position.set(0.32, 0.2, -0.75);
      muzzleMesh.visible = false;
      group.add(muzzleMesh);
    }

    const ent: OfflineEntity = {
      id,
      name,
      isZombie,
      root: group,
      bodyMesh,
      headMesh,
      muzzleMesh,
      hp: maxHp,
      maxHp,
      alive: true,
      respawnTimer: 0,
      attackCooldown: 1.0 + Math.random(),
      muzzleTimer: 0,
      flashTimer: 0,
      strafeDir: 1,
      strafeTimer: 1.2,
      speed,
    };

    bodyMesh.userData.botRef = ent;
    headMesh.userData.botRef = ent;
    headMesh.userData.isHead = true;

    this.root.add(group);
    this.hitMeshes.push(bodyMesh, headMesh);
    return ent;
  }
}
