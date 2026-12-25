import * as THREE from 'three';

export interface WeaponStats {
  name: string;
  damage: number;
  fireRateRpm: number;
  magSize: number;
  reserveMax: number;
  reloadTime: number;
  range: number;
  recoilPitch: number;
  recoilYaw: number;
  color: number;
}

export const DEFAULT_RIFLE_STATS: WeaponStats = {
  name: 'M4A1 Tactical',
  damage: 28,
  fireRateRpm: 680,
  magSize: 30,
  reserveMax: 120,
  reloadTime: 1.65,
  range: 120,
  recoilPitch: 0.022,
  recoilYaw: 0.008,
  color: 0x2b303a,
};

export const DEFAULT_PISTOL_STATS: WeaponStats = {
  name: 'P226 Sidearm',
  damage: 34,
  fireRateRpm: 400,
  magSize: 15,
  reserveMax: 60,
  reloadTime: 1.2,
  range: 85,
  recoilPitch: 0.018,
  recoilYaw: 0.005,
  color: 0x475569,
};

export interface HitResult {
  hit: boolean;
  point?: THREE.Vector3;
  object?: THREE.Object3D;
  isHeadshot?: boolean;
}

export class BasicWeapon {
  public ammoInMag: number;
  public reserveAmmo: number;
  public isReloading = false;
  public isAds = false;

  private fireCooldown = 0;
  private reloadTimer = 0;
  private readonly raycaster = new THREE.Raycaster();
  private readonly viewModel: THREE.Group;
  private readonly muzzleFlash: THREE.Mesh;
  private muzzleTimer = 0;
  private kickOffset = 0;
  private adsBlend = 0;

  constructor(
    public readonly stats: WeaponStats,
    camera: THREE.PerspectiveCamera
  ) {
    this.ammoInMag = stats.magSize;
    this.reserveAmmo = stats.reserveMax;

    this.viewModel = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.1, 0.48),
      new THREE.MeshLambertMaterial({ color: stats.color })
    );
    body.position.set(0.24, -0.22, -0.45);
    this.viewModel.add(body);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.25, 8),
      new THREE.MeshLambertMaterial({ color: 0x16191f })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0.24, -0.2, -0.75);
    this.viewModel.add(barrel);

    this.muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.045, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffd166 })
    );
    this.muzzleFlash.position.set(0.24, -0.2, -0.9);
    this.muzzleFlash.visible = false;
    this.viewModel.add(this.muzzleFlash);

    camera.add(this.viewModel);
  }

  public setVisible(visible: boolean): void {
    this.viewModel.visible = visible;
    if (!visible) {
      this.muzzleFlash.visible = false;
    }
  }

  public startReload(): void {
    if (this.isReloading) return;
    if (this.ammoInMag >= this.stats.magSize || this.reserveAmmo <= 0) return;
    this.isReloading = true;
    this.reloadTimer = this.stats.reloadTime;
  }

  public tryFire(
    camera: THREE.PerspectiveCamera,
    targets: THREE.Object3D[]
  ): { fired: boolean; hitResult: HitResult } {
    if (this.isReloading || this.fireCooldown > 0) {
      return { fired: false, hitResult: { hit: false } };
    }
    if (this.ammoInMag <= 0) {
      this.startReload();
      return { fired: false, hitResult: { hit: false } };
    }

    this.ammoInMag--;
    this.fireCooldown = 60 / this.stats.fireRateRpm;
    this.muzzleFlash.visible = true;
    this.muzzleTimer = 0.045;
    this.kickOffset = 0.05;

    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);
    this.raycaster.far = this.stats.range;
    const hits = this.raycaster.intersectObjects(targets, false);

    if (hits.length > 0) {
      const first = hits[0];
      return {
        fired: true,
        hitResult: {
          hit: true,
          point: first.point,
          object: first.object,
          isHeadshot: Boolean(first.object.userData.isHead),
        },
      };
    }

    return { fired: true, hitResult: { hit: false } };
  }

  public update(dt: number): void {
    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }

    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) {
        this.muzzleFlash.visible = false;
      }
    }

    this.adsBlend += ((this.isAds ? 1 : 0) - this.adsBlend) * Math.min(1, dt * 14);
    this.kickOffset *= Math.max(0, 1 - dt * 16);

    // Move weapon slightly toward center when aiming down sights
    this.viewModel.position.x = -0.14 * this.adsBlend;
    this.viewModel.position.y = (this.isReloading ? -0.14 : 0) + 0.04 * this.adsBlend;
    this.viewModel.position.z = this.kickOffset + 0.06 * this.adsBlend;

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
}
