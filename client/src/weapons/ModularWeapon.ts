import * as THREE from 'three';
import {
  computeWeaponStats,
  type EquippedAttachments,
  type FireRay,
  type SharedWeaponConfig,
  type WeaponId,
} from '@realstrike/shared';
import type { WeaponAudio } from '../audio/WeaponAudio.ts';

export interface HitResult {
  hit: boolean;
  point?: THREE.Vector3;
  object?: THREE.Object3D;
  damageMultiplier?: number;
}

interface ShellCasing {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
}

export class ModularWeapon {
  public stats: SharedWeaponConfig;
  public ammoInMag: number;
  public reserveAmmo: number;
  public isReloading = false;
  public isAds = false;
  public shellEjectionEnabled = true;
  public attachments: EquippedAttachments;

  private fireCooldown = 0;
  private reloadTimer = 0;
  private inspectTimer = 0;
  private swapTimer = 0;
  private muzzleTimer = 0;
  private kickOffset = 0;
  private kickRot = 0;
  private adsBlend = 0;

  private readonly raycaster = new THREE.Raycaster();
  private readonly viewModel = new THREE.Group();
  private readonly modelRoot = new THREE.Group();
  private readonly muzzleFlash: THREE.Mesh;
  private readonly shells: ShellCasing[] = [];
  private readonly shellGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.028, 6);
  private readonly shellMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });

  constructor(
    public weaponId: WeaponId,
    attachments: EquippedAttachments,
    private readonly camera: THREE.PerspectiveCamera,
    private readonly scene: THREE.Scene,
    private readonly audio: WeaponAudio
  ) {
    this.attachments = { ...attachments };
    this.stats = computeWeaponStats(weaponId, this.attachments);
    this.ammoInMag = this.stats.magSize;
    this.reserveAmmo = this.stats.reserveMax;

    this.muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    this.muzzleFlash.visible = false;

    this.viewModel.add(this.modelRoot);
    this.viewModel.add(this.muzzleFlash);
    this.camera.add(this.viewModel);

    this.rebuildMesh();
  }

  public reconfigure(weaponId: WeaponId, attachments: EquippedAttachments): void {
    this.weaponId = weaponId;
    this.attachments = { ...attachments };
    this.stats = computeWeaponStats(weaponId, this.attachments);
    this.ammoInMag = this.stats.magSize;
    this.reserveAmmo = this.stats.reserveMax;
    this.isReloading = false;
    this.reloadTimer = 0;
    this.rebuildMesh();
  }

  public setVisible(visible: boolean): void {
    this.viewModel.visible = visible;
    if (visible) {
      this.swapTimer = 0.22;
      this.inspectTimer = 0;
    } else {
      this.muzzleFlash.visible = false;
    }
  }

  public triggerInspect(): void {
    if (!this.isReloading && this.inspectTimer <= 0) {
      this.inspectTimer = 1.4;
    }
  }

  public startReload(): void {
    if (this.isReloading) return;
    if (this.ammoInMag >= this.stats.magSize || this.reserveAmmo <= 0) return;
    this.isReloading = true;
    this.inspectTimer = 0;
    this.reloadTimer = this.stats.reloadTime;
    this.audio.playReload();
  }

  public resetAmmo(): void {
    this.ammoInMag = this.stats.magSize;
    this.reserveAmmo = this.stats.reserveMax;
    this.isReloading = false;
    this.reloadTimer = 0;
  }

  public tryFire(
    camera: THREE.PerspectiveCamera,
    targets: THREE.Object3D[]
  ): {
    fired: boolean;
    rays: FireRay[];
    hits: HitResult[];
  } {
    if (this.isReloading || this.fireCooldown > 0 || this.swapTimer > 0) {
      return { fired: false, rays: [], hits: [] };
    }
    if (this.ammoInMag <= 0) {
      this.audio.playEmpty();
      this.startReload();
      return { fired: false, rays: [], hits: [] };
    }

    this.ammoInMag--;
    this.inspectTimer = 0;
    this.fireCooldown = 60 / this.stats.fireRateRpm;

    const isSuppressed = this.attachments.muzzle === 'muzzle_suppressor';
    this.muzzleFlash.visible = !isSuppressed;
    this.muzzleTimer = 0.04;
    this.kickOffset = this.stats.category === 'shotgun' || this.stats.category === 'sniper' ? 0.09 : 0.05;
    this.kickRot = this.stats.category === 'pistol' ? 0.14 : 0.07;

    this.audio.playFire(this.stats.category, isSuppressed);
    if (
      this.shellEjectionEnabled &&
      this.stats.category !== 'sniper' &&
      this.stats.category !== 'shotgun'
    ) {
      this.spawnShell();
    }

    const spread = this.isAds ? this.stats.adsSpread : this.stats.hipSpread;
    const rays: FireRay[] = [];
    const hits: HitResult[] = [];

    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

    for (let i = 0; i < this.stats.pellets; i++) {
      const rx = (Math.random() - 0.5) * 2 * spread;
      const ry = (Math.random() - 0.5) * 2 * spread;
      const dir = camForward
        .clone()
        .addScaledVector(camRight, rx)
        .addScaledVector(camUp, ry)
        .normalize();

      rays.push({ dirX: dir.x, dirY: dir.y, dirZ: dir.z });

      if (targets.length > 0) {
        this.raycaster.set(camera.position, dir);
        this.raycaster.far = this.stats.range;
        const found = this.raycaster.intersectObjects(targets, false);
        if (found.length > 0) {
          hits.push({
            hit: true,
            point: found[0].point,
            object: found[0].object,
          });
        }
      }
    }

    return { fired: true, rays, hits };
  }

  public update(dt: number): void {
    if (this.fireCooldown > 0) this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    if (this.swapTimer > 0) this.swapTimer = Math.max(0, this.swapTimer - dt);
    if (this.inspectTimer > 0) this.inspectTimer = Math.max(0, this.inspectTimer - dt);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleFlash.visible = false;
    }

    this.adsBlend += ((this.isAds ? 1 : 0) - this.adsBlend) * Math.min(1, dt * this.stats.adsSpeed);
    this.kickOffset *= Math.max(0, 1 - dt * 16);
    this.kickRot *= Math.max(0, 1 - dt * 14);

    const swapDrop = this.swapTimer > 0 ? -(this.swapTimer / 0.22) * 0.22 : 0;
    const reloadDrop = this.isReloading ? -0.15 : 0;
    const inspectYaw = this.inspectTimer > 0 ? Math.sin((this.inspectTimer / 1.4) * Math.PI) * 0.65 : 0;

    this.viewModel.position.x = -0.15 * this.adsBlend;
    this.viewModel.position.y = reloadDrop + swapDrop + 0.035 * this.adsBlend;
    this.viewModel.position.z = this.kickOffset + 0.06 * this.adsBlend;
    this.viewModel.rotation.x = this.kickRot + (this.isReloading ? -0.32 : 0);
    this.viewModel.rotation.y = inspectYaw;

    // Update ejected shells
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      s.vel.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += 12 * dt;
      s.mesh.rotation.z += 9 * dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.shells.splice(i, 1);
      }
    }

    if (this.isReloading) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        const needed = this.stats.magSize - this.ammoInMag;
        const toLoad = Math.min(needed, this.reserveAmmo);
        this.ammoInMag += toLoad;
        this.reserveAmmo -= toLoad;
        this.isReloading = false;
      }
    }
  }

  private spawnShell(): void {
    if (this.shells.length >= 12) {
      const oldest = this.shells.shift();
      if (oldest) this.scene.remove(oldest.mesh);
    }
    const mesh = new THREE.Mesh(this.shellGeo, this.shellMat);
    const worldPos = new THREE.Vector3(0.28, -0.16, -0.42).applyMatrix4(
      this.camera.matrixWorld
    );
    mesh.position.copy(worldPos);
    const right = new THREE.Vector3(1, 0.5, 0)
      .applyQuaternion(this.camera.quaternion)
      .multiplyScalar(1.6 + Math.random() * 0.6);
    this.scene.add(mesh);
    this.shells.push({ mesh, vel: right, life: 0.45 });
  }

  private rebuildMesh(): void {
    while (this.modelRoot.children.length > 0) {
      this.modelRoot.remove(this.modelRoot.children[0]);
    }

    const bodyMat = new THREE.MeshLambertMaterial({ color: this.stats.color });
    const darkMat = new THREE.MeshLambertMaterial({ color: 0x16191f });
    const accentMat = new THREE.MeshLambertMaterial({ color: 0x64748b });

    const cat = this.stats.category;
    const isPistol = cat === 'pistol';
    const isSniper = cat === 'sniper';
    const isLmg = cat === 'lmg';
    const isShotgun = cat === 'shotgun';
    const isSmg = cat === 'smg';

    const bodyLen = isPistol ? 0.24 : isSmg ? 0.36 : isSniper ? 0.58 : isLmg ? 0.54 : 0.46;
    const bodyW = isLmg ? 0.11 : isPistol ? 0.05 : 0.075;
    const bodyH = isPistol ? 0.08 : isLmg ? 0.12 : 0.095;

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(bodyW, bodyH, bodyLen), bodyMat);
    receiver.position.set(0.24, -0.22, -0.45);
    this.modelRoot.add(receiver);

    const barrelLen = isPistol ? 0.14 : isSmg ? 0.18 : isSniper ? 0.48 : isShotgun ? 0.36 : 0.28;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, barrelLen, 8),
      darkMat
    );
    barrel.rotation.x = Math.PI / 2;
    const barrelZ = -0.45 - bodyLen / 2 - barrelLen / 2;
    barrel.position.set(0.24, -0.2, barrelZ);
    this.modelRoot.add(barrel);

    // Magazine mesh
    const isExtMag = this.attachments.magazine === 'mag_extended';
    const magW = isLmg ? 0.12 : 0.04;
    const magH = isLmg ? 0.14 : isExtMag ? 0.18 : 0.12;
    const mag = new THREE.Mesh(new THREE.BoxGeometry(magW, magH, 0.06), darkMat);
    mag.position.set(0.24, -0.29 - (isExtMag ? 0.02 : 0), -0.44);
    this.modelRoot.add(mag);

    // Optic attachment
    if (this.attachments.optic === 'optic_red_dot') {
      const optic = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.042, 0.07), darkMat);
      optic.position.set(0.24, -0.155, -0.44);
      this.modelRoot.add(optic);
    } else if (this.attachments.optic === 'optic_acog' || isSniper) {
      const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.18, 8), darkMat);
      scope.rotation.x = Math.PI / 2;
      scope.position.set(0.24, -0.15, -0.44);
      this.modelRoot.add(scope);
    }

    // Muzzle attachment
    const muzzleZ = -0.45 - bodyLen / 2 - barrelLen;
    if (this.attachments.muzzle === 'muzzle_suppressor') {
      const supp = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.18, 8), darkMat);
      supp.rotation.x = Math.PI / 2;
      supp.position.set(0.24, -0.2, muzzleZ - 0.07);
      this.modelRoot.add(supp);
      this.muzzleFlash.position.set(0.24, -0.2, muzzleZ - 0.18);
    } else if (this.attachments.muzzle === 'muzzle_compensator') {
      const comp = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.07), accentMat);
      comp.position.set(0.24, -0.2, muzzleZ - 0.03);
      this.modelRoot.add(comp);
      this.muzzleFlash.position.set(0.24, -0.2, muzzleZ - 0.09);
    } else {
      this.muzzleFlash.position.set(0.24, -0.2, muzzleZ - 0.04);
    }

    // Underbarrel grip
    if (this.attachments.grip === 'grip_vertical') {
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.1, 6), darkMat);
      grip.position.set(0.24, -0.3, -0.58);
      this.modelRoot.add(grip);
    } else if (this.attachments.grip === 'grip_angled') {
      const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.09), accentMat);
      grip.position.set(0.24, -0.27, -0.58);
      this.modelRoot.add(grip);
    }
  }
}
