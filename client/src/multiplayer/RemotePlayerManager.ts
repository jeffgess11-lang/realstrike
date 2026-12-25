import * as THREE from 'three';
import type { RemotePlayerSnapshot } from './NetworkClient.ts';

interface RemoteAvatar {
  root: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  targetPos: THREE.Vector3;
  targetYaw: number;
  crouching: boolean;
  alive: boolean;
  labelSprite: THREE.Sprite;
  labelCtx: CanvasRenderingContext2D;
  labelTex: THREE.CanvasTexture;
  lastName: string;
  lastHp: number;
}

export class RemotePlayerManager {
  private avatars = new Map<string, RemoteAvatar>();

  constructor(private readonly scene: THREE.Scene) {}

  public syncPlayer(snap: RemotePlayerSnapshot, localSessionId: string): void {
    if (snap.id === localSessionId) return;

    let avatar = this.avatars.get(snap.id);
    if (!avatar) {
      avatar = this.createAvatar(snap);
      this.avatars.set(snap.id, avatar);
      this.scene.add(avatar.root);
    }

    avatar.targetPos.set(snap.x, snap.y, snap.z);
    avatar.targetYaw = snap.yaw;
    avatar.crouching = snap.crouching;
    avatar.alive = snap.alive;
    avatar.root.visible = snap.alive;

    const teamColor = snap.team === 2 ? 0xef4444 : snap.team === 1 ? 0x3b82f6 : 0x6366f1;
    (avatar.bodyMesh.material as THREE.MeshLambertMaterial).color.setHex(teamColor);

    if (snap.name !== avatar.lastName || snap.hp !== avatar.lastHp) {
      this.redrawLabel(avatar, snap.name, snap.hp);
    }
  }

  public removePlayer(id: string): void {
    const avatar = this.avatars.get(id);
    if (!avatar) return;
    this.scene.remove(avatar.root);
    avatar.labelTex.dispose();
    this.avatars.delete(id);
  }

  public clearAll(): void {
    for (const id of [...this.avatars.keys()]) {
      this.removePlayer(id);
    }
  }

  public update(dt: number): void {
    const lerpFactor = Math.min(1, dt * 16);
    for (const avatar of this.avatars.values()) {
      if (!avatar.alive) continue;
      avatar.root.position.lerp(avatar.targetPos, lerpFactor);

      // Shortest-angle yaw interpolation
      let diff = avatar.targetYaw - avatar.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      avatar.root.rotation.y += diff * lerpFactor;

      const targetHeadY = avatar.crouching ? 0.25 : 0.65;
      avatar.headMesh.position.y += (targetHeadY - avatar.headMesh.position.y) * lerpFactor;
      avatar.bodyMesh.scale.y += ((avatar.crouching ? 0.68 : 1.0) - avatar.bodyMesh.scale.y) * lerpFactor;
    }
  }

  private createAvatar(snap: RemotePlayerSnapshot): RemoteAvatar {
    const root = new THREE.Group();
    root.position.set(snap.x, snap.y, snap.z);

    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.15, 0.42),
      new THREE.MeshLambertMaterial({ color: 0x3b82f6 })
    );
    bodyMesh.position.y = -0.25;
    root.add(bodyMesh);

    const headMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.42, 0.42),
      new THREE.MeshLambertMaterial({ color: 0xf1c27d })
    );
    headMesh.position.y = 0.65;
    root.add(headMesh);

    const gunMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.12, 0.65),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    gunMesh.position.set(0.32, 0.15, -0.35);
    root.add(gunMesh);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const labelCtx = canvas.getContext('2d')!;
    const labelTex = new THREE.CanvasTexture(canvas);
    const labelMat = new THREE.SpriteMaterial({ map: labelTex, depthTest: false });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 1.35, 0);
    labelSprite.scale.set(1.8, 0.45, 1);
    root.add(labelSprite);

    const avatar: RemoteAvatar = {
      root,
      bodyMesh,
      headMesh,
      targetPos: new THREE.Vector3(snap.x, snap.y, snap.z),
      targetYaw: snap.yaw,
      crouching: snap.crouching,
      alive: snap.alive,
      labelSprite,
      labelCtx,
      labelTex,
      lastName: '',
      lastHp: -1,
    };

    this.redrawLabel(avatar, snap.name, snap.hp);
    return avatar;
  }

  private redrawLabel(avatar: RemoteAvatar, name: string, hp: number): void {
    avatar.lastName = name;
    avatar.lastHp = hp;
    const ctx = avatar.labelCtx;
    ctx.clearRect(0, 0, 256, 64);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.fillRect(16, 4, 224, 52);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(name.slice(0, 14), 128, 28);

    // Health bar
    ctx.fillStyle = '#334155';
    ctx.fillRect(36, 38, 184, 10);
    const pct = Math.max(0, Math.min(1, hp / 100));
    ctx.fillStyle = pct > 0.4 ? '#22c55e' : '#ef4444';
    ctx.fillRect(36, 38, Math.round(184 * pct), 10);

    avatar.labelTex.needsUpdate = true;
  }
}
