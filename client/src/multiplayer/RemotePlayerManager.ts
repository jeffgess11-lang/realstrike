import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { RemotePlayerSnapshot } from './NetworkClient.ts';

interface RemoteAvatar {
  root: THREE.Group;
  fallbackGroup: THREE.Group;
  bodyMesh: THREE.Mesh;
  headMesh: THREE.Mesh;
  teamRingMat: THREE.MeshBasicMaterial;
  visualModel?: THREE.Object3D;
  mixer?: THREE.AnimationMixer;
  runAction?: THREE.AnimationAction;
  deathAction?: THREE.AnimationAction;
  deathShowTimer: number;
  targetPos: THREE.Vector3;
  targetYaw: number;
  crouching: boolean;
  alive: boolean;
  labelSprite: THREE.Sprite;
  labelCtx: CanvasRenderingContext2D;
  labelTex: THREE.CanvasTexture;
  lastName: string;
  lastHp: number;
  lastTeam: number;
}

export class RemotePlayerManager {
  private avatars = new Map<string, RemoteAvatar>();
  private readonly gltfLoader = new GLTFLoader();
  private playerGltf: GLTF | null = null;

  constructor(private readonly scene: THREE.Scene) {
    void this.preloadPlayerModel();
  }

  private async preloadPlayerModel(): Promise<void> {
    try {
      this.playerGltf = await this.gltfLoader.loadAsync('/models/player.glb');
      for (const avatar of this.avatars.values()) {
        if (!avatar.visualModel) {
          this.attachPlayerSkin(avatar);
        }
      }
    } catch (err) {
      console.warn('[RemotePlayerManager] Could not load /models/player.glb, using fallback:', err);
    }
  }

  private attachPlayerSkin(avatar: RemoteAvatar): void {
    if (!this.playerGltf) return;

    avatar.fallbackGroup.visible = false;

    const cloned = SkeletonUtils.clone(this.playerGltf.scene);
    cloned.position.set(0, -0.92, 0);
    cloned.rotation.y = Math.PI;
    cloned.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).frustumCulled = true;
      }
    });

    avatar.root.add(cloned);
    avatar.visualModel = cloned;

    const clips = this.playerGltf.animations ?? [];
    if (clips.length > 0) {
      const mixer = new THREE.AnimationMixer(cloned);
      const runClip = clips.find((c) => /run/i.test(c.name)) ?? clips[0];
      const deathClip = clips.find((c) => /death/i.test(c.name));

      const runAction = mixer.clipAction(runClip);
      runAction.play();
      avatar.runAction = runAction;

      if (deathClip) {
        const deathAction = mixer.clipAction(deathClip);
        deathAction.setLoop(THREE.LoopOnce, 1);
        deathAction.clampWhenFinished = true;
        avatar.deathAction = deathAction;
      }
      avatar.mixer = mixer;
    }
  }

  public syncPlayer(snap: RemotePlayerSnapshot, localSessionId: string): void {
    if (snap.id === localSessionId) return;

    let avatar = this.avatars.get(snap.id);
    if (!avatar) {
      avatar = this.createAvatar(snap);
      this.avatars.set(snap.id, avatar);
      this.scene.add(avatar.root);
    }

    const wasAlive = avatar.alive;
    avatar.targetPos.set(snap.x, snap.y, snap.z);
    avatar.targetYaw = snap.yaw;
    avatar.crouching = snap.crouching;
    avatar.alive = snap.alive;

    if (wasAlive && !snap.alive) {
      // Trigger Death animation and keep visible for ~1.8s
      avatar.deathShowTimer = 1.85;
      avatar.root.visible = true;
      if (avatar.deathAction) {
        avatar.runAction?.fadeOut(0.12);
        avatar.deathAction.reset().fadeIn(0.1).play();
      }
    } else if (!wasAlive && snap.alive) {
      // Respawned: switch back to Run animation
      avatar.deathShowTimer = 0;
      avatar.root.visible = true;
      avatar.root.position.set(snap.x, snap.y, snap.z);
      if (avatar.runAction) {
        avatar.deathAction?.stop();
        avatar.runAction.reset().play();
      }
    } else if (snap.alive) {
      avatar.root.visible = true;
    }

    const teamColor = snap.team === 2 ? 0xef4444 : snap.team === 1 ? 0x3b82f6 : 0x6366f1;
    (avatar.bodyMesh.material as THREE.MeshLambertMaterial).color.setHex(teamColor);
    avatar.teamRingMat.color.setHex(teamColor);

    if (
      snap.name !== avatar.lastName ||
      snap.hp !== avatar.lastHp ||
      snap.team !== avatar.lastTeam
    ) {
      this.redrawLabel(avatar, snap.name, snap.hp, snap.team);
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
      if (!avatar.alive) {
        if (avatar.deathShowTimer > 0) {
          avatar.deathShowTimer -= dt;
          avatar.mixer?.update(dt);
          if (avatar.deathShowTimer <= 0) {
            avatar.root.visible = false;
          }
        }
        continue;
      }

      const moveDist = avatar.root.position.distanceTo(avatar.targetPos);
      if (avatar.runAction) {
        avatar.runAction.timeScale = moveDist > 0.04 ? 1.0 : 0.12;
      }
      avatar.mixer?.update(dt);

      avatar.root.position.lerp(avatar.targetPos, lerpFactor);

      let diff = avatar.targetYaw - avatar.root.rotation.y;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      avatar.root.rotation.y += diff * lerpFactor;

      if (avatar.visualModel) {
        const targetScaleY = avatar.crouching ? 0.78 : 1.0;
        avatar.visualModel.scale.y += (targetScaleY - avatar.visualModel.scale.y) * lerpFactor;
      } else {
        const targetHeadY = avatar.crouching ? 0.25 : 0.65;
        avatar.headMesh.position.y += (targetHeadY - avatar.headMesh.position.y) * lerpFactor;
        avatar.bodyMesh.scale.y +=
          ((avatar.crouching ? 0.68 : 1.0) - avatar.bodyMesh.scale.y) * lerpFactor;
      }
    }
  }

  private createAvatar(snap: RemotePlayerSnapshot): RemoteAvatar {
    const root = new THREE.Group();
    root.position.set(snap.x, snap.y, snap.z);

    const fallbackGroup = new THREE.Group();
    const bodyMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 1.15, 0.42),
      new THREE.MeshLambertMaterial({ color: 0x3b82f6 })
    );
    bodyMesh.position.y = -0.25;
    fallbackGroup.add(bodyMesh);

    const headMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.42, 0.42),
      new THREE.MeshLambertMaterial({ color: 0xf1c27d })
    );
    headMesh.position.y = 0.65;
    fallbackGroup.add(headMesh);

    const gunMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.1, 0.12, 0.65),
      new THREE.MeshLambertMaterial({ color: 0x1e293b })
    );
    gunMesh.position.set(0.32, 0.15, -0.35);
    fallbackGroup.add(gunMesh);
    root.add(fallbackGroup);

    const teamRingMat = new THREE.MeshBasicMaterial({
      color: 0x3b82f6,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
    });
    const teamRing = new THREE.Mesh(new THREE.RingGeometry(0.36, 0.46, 20), teamRingMat);
    teamRing.rotation.x = -Math.PI / 2;
    teamRing.position.y = -0.88;
    root.add(teamRing);

    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const labelCtx = canvas.getContext('2d')!;
    const labelTex = new THREE.CanvasTexture(canvas);
    const labelMat = new THREE.SpriteMaterial({ map: labelTex, depthTest: false });
    const labelSprite = new THREE.Sprite(labelMat);
    labelSprite.position.set(0, 1.38, 0);
    labelSprite.scale.set(1.8, 0.45, 1);
    root.add(labelSprite);

    const avatar: RemoteAvatar = {
      root,
      fallbackGroup,
      bodyMesh,
      headMesh,
      teamRingMat,
      deathShowTimer: 0,
      targetPos: new THREE.Vector3(snap.x, snap.y, snap.z),
      targetYaw: snap.yaw,
      crouching: snap.crouching,
      alive: snap.alive,
      labelSprite,
      labelCtx,
      labelTex,
      lastName: '',
      lastHp: -1,
      lastTeam: -1,
    };

    if (this.playerGltf) {
      this.attachPlayerSkin(avatar);
    }

    this.redrawLabel(avatar, snap.name, snap.hp, snap.team);
    return avatar;
  }

  private redrawLabel(avatar: RemoteAvatar, name: string, hp: number, team: number): void {
    avatar.lastName = name;
    avatar.lastHp = hp;
    avatar.lastTeam = team;
    const ctx = avatar.labelCtx;
    ctx.clearRect(0, 0, 256, 64);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    ctx.fillRect(16, 4, 224, 52);

    ctx.fillStyle = team === 2 ? '#fca5a5' : team === 1 ? '#93c5fd' : '#f8fafc';
    ctx.font = 'bold 22px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(name.slice(0, 14), 128, 28);

    ctx.fillStyle = '#334155';
    ctx.fillRect(36, 38, 184, 10);
    const pct = Math.max(0, Math.min(1, hp / 100));
    ctx.fillStyle = pct > 0.4 ? '#22c55e' : '#ef4444';
    ctx.fillRect(36, 38, Math.round(184 * pct), 10);

    avatar.labelTex.needsUpdate = true;
  }
}
