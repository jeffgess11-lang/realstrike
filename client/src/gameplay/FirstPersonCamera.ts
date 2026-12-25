import * as THREE from 'three';

export class FirstPersonCamera {
  public yaw = 0;
  public pitch = 0;
  public mouseSensitivity = 0.0022;
  public touchSensitivity = 0.0045;
  public adsSensitivityMultiplier = 0.55;
  public baseFov = 75;
  public adsFov = 54;
  public adsSpeed = 14;
  public isAds = false;

  private currentFov = 75;
  private recoilPitch = 0;
  private recoilYaw = 0;
  private readonly maxPitch = Math.PI / 2 - 0.04;

  constructor(public readonly camera: THREE.PerspectiveCamera) {
    this.camera.rotation.order = 'YXZ';
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  public applyLookDelta(dx: number, dy: number, source: 'mouse' | 'touch' = 'mouse'): void {
    const baseSens = source === 'touch' ? this.touchSensitivity : this.mouseSensitivity;
    const sens = this.isAds ? baseSens * this.adsSensitivityMultiplier : baseSens;
    this.yaw -= dx * sens;
    this.pitch -= dy * sens;
    this.pitch = Math.max(-this.maxPitch, Math.min(this.maxPitch, this.pitch));
  }

  public addRecoil(pitchKick: number, yawKick: number): void {
    const scale = this.isAds ? 0.72 : 1.0;
    this.recoilPitch += pitchKick * scale;
    this.recoilYaw += yawKick * scale;
  }

  public update(dt: number, position: { x: number; y: number; z: number }, eyeHeight: number): void {
    const recovery = Math.min(1, dt * 12);
    this.recoilPitch *= 1 - recovery;
    this.recoilYaw *= 1 - recovery;

    const targetFov = this.isAds ? this.adsFov : this.baseFov;
    if (Math.abs(this.currentFov - targetFov) > 0.05) {
      this.currentFov += (targetFov - this.currentFov) * Math.min(1, dt * this.adsSpeed);
      this.camera.fov = this.currentFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.position.set(position.x, position.y + eyeHeight - 0.9, position.z);
    this.camera.rotation.y = this.yaw + this.recoilYaw;
    this.camera.rotation.x = Math.max(
      -this.maxPitch,
      Math.min(this.maxPitch, this.pitch + this.recoilPitch)
    );
  }
}
