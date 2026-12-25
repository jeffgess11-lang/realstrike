import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { type LoadoutSelection, type MapId, MAPS, type WeaponId } from '@realstrike/shared';
import { PlayerController, type InputState } from './gameplay/PlayerController.ts';
import { FirstPersonCamera } from './gameplay/FirstPersonCamera.ts';
import { OfflineBotManager, type SoloMode } from './gameplay/OfflineBots.ts';
import { ModularWeapon } from './weapons/ModularWeapon.ts';
import { WeaponAudio } from './audio/WeaponAudio.ts';
import { WorldMap } from './maps/WorldMap.ts';
import { ObjectiveVisuals } from './maps/ObjectiveVisuals.ts';
import { isTouchDevice, loadControlSettings } from './controls/TouchSettings.ts';
import { TouchControls } from './controls/TouchControls.ts';
import { SettingsPanel } from './ui/SettingsPanel.ts';
import { NetworkClient, type RemotePlayerSnapshot } from './multiplayer/NetworkClient.ts';
import { RemotePlayerManager } from './multiplayer/RemotePlayerManager.ts';
import { MainMenu } from './ui/MainMenu.ts';
import { MatchHud } from './ui/MatchHud.ts';
import { LoadoutModal, loadSavedLoadout } from './ui/LoadoutModal.ts';
import { ProgressionStore } from './progression/ProgressionStore.ts';
import {
  loadGraphicsConfig,
  PerformanceManager,
} from './rendering/PerformanceManager.ts';

const appEl = document.getElementById('app')!;
const webglStatusEl = document.getElementById('webgl-status')!;
const serverStatusEl = document.getElementById('server-status')!;
const fpsStatusEl = document.getElementById('fps-status')!;
const ammoHudEl = document.getElementById('ammo-hud')!;
const hitmarkerEl = document.getElementById('hitmarker')!;
const playPromptEl = document.getElementById('play-prompt')!;
const settingsBtnEl = document.getElementById('btn-settings')!;
const lobbyBtnEl = document.getElementById('btn-lobby')!;
const scoreboardBtnEl = document.getElementById('btn-scoreboard')!;
const loadoutBtnEl = document.getElementById('btn-loadout')!;

function initWebGL2(): THREE.WebGLRenderer | null {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    powerPreference: 'high-performance',
  });

  if (!gl) {
    webglStatusEl.innerHTML = 'WebGL2: <span class="badge-warn">Not Supported</span>';
    return null;
  }

  webglStatusEl.innerHTML = 'WebGL2: <span class="badge-ok">Active</span>';
  const renderer = new THREE.WebGLRenderer({
    canvas,
    context: gl,
    antialias: false,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  appEl.appendChild(renderer.domElement);
  return renderer;
}

async function checkServerHealth(): Promise<void> {
  const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVER_URL;
  const base = envUrl
    ? envUrl.replace(/\/+$/, '')
    : window.location.port === '5173'
      ? `${window.location.protocol}//${window.location.hostname || 'localhost'}:2567`
      : window.location.origin;
  try {
    const res = await fetch(`${base}/health`);
    serverStatusEl.innerHTML = res.ok
      ? 'Server: <span class="badge-ok">Connected</span>'
      : 'Server: <span class="badge-warn">Error</span>';
  } catch {
    serverStatusEl.innerHTML = 'Server: <span class="badge-warn">Offline</span>';
  }
}

async function main(): Promise<void> {
  const renderer = initWebGL2();
  if (!renderer) return;

  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: -22, z: 0 });
  const characterController = world.createCharacterController(0.02);
  characterController.enableAutostep(0.45, 0.25, true);
  characterController.enableSnapToGround(0.35);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x141a24);
  scene.fog = new THREE.Fog(0x141a24, 25, 95);

  const controlSettings = loadControlSettings();
  const graphicsConfig = loadGraphicsConfig();
  let currentLoadout: LoadoutSelection = loadSavedLoadout();
  const progression = new ProgressionStore();

  const camera = new THREE.PerspectiveCamera(
    controlSettings.fov,
    window.innerWidth / window.innerHeight,
    0.05,
    450
  );
  scene.add(camera);

  scene.add(new THREE.AmbientLight(0xffffff, 0.78));
  const dirLight = new THREE.DirectionalLight(0xfff5e4, 1.25);
  dirLight.position.set(40, 80, 30);
  scene.add(dirLight);

  const perfManager = new PerformanceManager(graphicsConfig, renderer, camera, dirLight);

  const worldMap = new WorldMap(scene, world);
  const objectiveVisuals = new ObjectiveVisuals(scene);
  const player = new PlayerController(world, MAPS.monroe_108_w_elm.spawns[0]);
  const fpCamera = new FirstPersonCamera(camera);
  const weaponAudio = new WeaponAudio();
  weaponAudio.volume = controlSettings.audioVolume;
  const remotePlayers = new RemotePlayerManager(scene);
  const matchHud = new MatchHud((active) => {
    if (isMultiplayer) network.sendObjectiveAction(active);
  });

  await worldMap.loadMap('monroe_108_w_elm', perfManager.getProfile().useHighGlb);

  const weapons: [ModularWeapon, ModularWeapon] = [
    new ModularWeapon(
      currentLoadout.primaryId,
      currentLoadout.attachments[currentLoadout.primaryId] ?? {},
      camera,
      scene,
      weaponAudio
    ),
    new ModularWeapon(
      currentLoadout.secondaryId,
      currentLoadout.attachments[currentLoadout.secondaryId] ?? {},
      camera,
      scene,
      weaponAudio
    ),
  ];
  let activeWeaponIdx = 0;
  weapons[1].setVisible(false);

  let isMultiplayer = false;
  let currentMapId: MapId = 'monroe_108_w_elm';
  let localAlive = true;
  let soloHp = 100;
  let soloRegenDelay = 0;
  let soloRespawnTimer = 0;
  let localSessionId = '';
  const playerNames = new Map<string, string>();
  let scoreboardTouchToggle = false;
  let wasGrounded = true;
  let footstepTimer = 0;

  function getActiveWeapon(): ModularWeapon {
    return weapons[activeWeaponIdx];
  }

  function getActiveWeaponId(): WeaponId {
    return getActiveWeapon().weaponId;
  }

  const offlineBots = new OfflineBotManager(scene, {
    onPlayerDamaged: (damage) => {
      if (!localAlive) return;
      soloHp = Math.max(0, soloHp - damage);
      soloRegenDelay = 4.0;
      matchHud.showDamageFlash();
      if (soloHp <= 0) {
        localAlive = false;
        soloRespawnTimer = 3.0;
        progression.recordDeath();
      }
    },
    onBotEliminated: (name, isHeadshot) => {
      weaponAudio.playElimination();
      matchHud.showElimination(name, isHeadshot);
      progression.recordElimination(getActiveWeaponId(), isHeadshot);
    },
    onWaveCleared: (newWave) => {
      weaponAudio.playObjectiveCue();
      matchHud.showElimination(`WAVE ${newWave} INCOMING`, false);
      progression.recordZombieWave(newWave);
      weapons[0].resetAmmo();
      weapons[1].resetAmmo();
    },
  });

  function syncCameraToActiveWeapon(): void {
    const w = getActiveWeapon();
    fpCamera.mouseSensitivity = controlSettings.mouseSensitivity;
    fpCamera.touchSensitivity = controlSettings.touchSensitivity;
    fpCamera.adsSensitivityMultiplier = controlSettings.adsSensitivityMultiplier;
    fpCamera.baseFov = controlSettings.fov;
    fpCamera.adsFov = Math.min(controlSettings.fov - 8, w.stats.adsFov);
    fpCamera.adsSpeed = w.stats.adsSpeed;
    weaponAudio.volume = controlSettings.audioVolume;
  }
  syncCameraToActiveWeapon();

  function applyLoadout(loadout: LoadoutSelection): void {
    currentLoadout = loadout;
    weapons[0].reconfigure(
      loadout.primaryId,
      loadout.attachments[loadout.primaryId] ?? {}
    );
    weapons[1].reconfigure(
      loadout.secondaryId,
      loadout.attachments[loadout.secondaryId] ?? {}
    );
    activeWeaponIdx = 0;
    weapons[0].setVisible(true);
    weapons[1].setVisible(false);
    syncCameraToActiveWeapon();
    if (isMultiplayer) {
      network.sendLoadout({
        primaryId: loadout.primaryId,
        secondaryId: loadout.secondaryId,
        attachments: loadout.attachments,
      });
    }
  }

  function swapWeapon(): void {
    weapons[activeWeaponIdx].setVisible(false);
    activeWeaponIdx = activeWeaponIdx === 0 ? 1 : 0;
    weapons[activeWeaponIdx].setVisible(true);
    weapons[activeWeaponIdx].isAds = fpCamera.isAds;
    syncCameraToActiveWeapon();
    if (isMultiplayer) {
      network.sendSwitchWeapon(getActiveWeaponId());
    }
  }

  const input: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    sprint: false,
    jump: false,
    crouch: false,
  };
  let isFiring = false;
  let hitmarkerTimeout: number | undefined;

  function showHitmarker(isHeadshot = false): void {
    weaponAudio.playHitmarker(isHeadshot);
    hitmarkerEl.style.borderColor = isHeadshot ? '#ef4444' : '#facc15';
    hitmarkerEl.style.opacity = '1';
    if (hitmarkerTimeout) window.clearTimeout(hitmarkerTimeout);
    hitmarkerTimeout = window.setTimeout(() => {
      hitmarkerEl.style.opacity = '0';
    }, 90);
  }

  const network = new NetworkClient({
    onJoined: (sessionId, _roomCode, _isPrivate, mapId) => {
      localSessionId = sessionId;
      isMultiplayer = true;
      currentMapId = mapId;
      localAlive = true;
      offlineBots.stop();
      void worldMap.loadMap(mapId).then(() => {
        worldMap.setTargetsEnabled(false);
      });
      matchHud.setMultiplayerActive(true);
      mainMenu.close();
      progression.recordMatchPlayed();
      network.sendLoadout({
        primaryId: currentLoadout.primaryId,
        secondaryId: currentLoadout.secondaryId,
        attachments: currentLoadout.attachments,
      });
      syncPromptVisibility();
    },
    onDisconnected: (reason) => {
      isMultiplayer = false;
      remotePlayers.clearAll();
      objectiveVisuals.clear();
      worldMap.setTargetsEnabled(true);
      matchHud.setMultiplayerActive(false);
      if (document.pointerLockElement) document.exitPointerLock();
      mainMenu.open(reason);
      syncPromptVisibility();
    },
    onPlayerAdded: (p: RemotePlayerSnapshot) => {
      playerNames.set(p.id, p.name);
      remotePlayers.syncPlayer(p, localSessionId);
    },
    onPlayerUpdated: (p: RemotePlayerSnapshot) => {
      playerNames.set(p.id, p.name);
      remotePlayers.syncPlayer(p, localSessionId);
      if (p.id === localSessionId) localAlive = p.alive;
    },
    onPlayerRemoved: (id) => {
      playerNames.delete(id);
      remotePlayers.removePlayer(id);
    },
    onHitConfirm: (msg) => {
      showHitmarker(msg.isHeadshot);
      if (msg.eliminated) {
        weaponAudio.playElimination();
        progression.recordElimination(getActiveWeaponId(), msg.isHeadshot);
        matchHud.showElimination(
          playerNames.get(msg.victimId) ?? 'Enemy',
          msg.isHeadshot
        );
      }
    },
    onDamaged: () => {
      matchHud.showDamageFlash();
    },
    onKillfeed: (msg) => {
      matchHud.pushKillfeed(msg);
      if (msg.victimId === localSessionId) {
        progression.recordDeath();
      }
    },
    onRoundOver: (msg) => {
      weaponAudio.playObjectiveCue();
      matchHud.showRoundOver(msg);
    },
    onMatchOver: (msg) => {
      weaponAudio.playObjectiveCue();
      matchHud.showMatchOver(msg);
    },
    onRespawn: (pos) => {
      localAlive = true;
      player.teleport(pos);
      weapons[0].resetAmmo();
      weapons[1].resetAmmo();
    },
    onStateTick: (state) => {
      for (const [, p] of state.players) {
        playerNames.set(p.id, p.name);
        remotePlayers.syncPlayer(p, localSessionId);
        if (p.id === localSessionId) localAlive = p.alive;
      }
      objectiveVisuals.sync(state.objectives, state.mode, state.bombSite);
      matchHud.updateFromState(state, localSessionId, network.pingMs);
    },
  });

  const mainMenu = new MainMenu(progression, {
    onPlaySolo: async (mapId: MapId, soloMode: SoloMode) => {
      await network.leave();
      isMultiplayer = false;
      currentMapId = mapId;
      localAlive = true;
      soloHp = 100;
      soloRegenDelay = 0;
      soloRespawnTimer = 0;
      remotePlayers.clearAll();
      objectiveVisuals.clear();
      await worldMap.loadMap(mapId);
      worldMap.setTargetsEnabled(soloMode === 'practice');
      player.teleport(MAPS[mapId].spawns[0]);
      weapons[0].resetAmmo();
      weapons[1].resetAmmo();
      matchHud.setMultiplayerActive(false);
      offlineBots.start(soloMode, mapId);
      if (soloMode !== 'practice') progression.recordMatchPlayed();
      syncPromptVisibility();
    },
    onQuickPlay: (name, mapId, mode) => network.quickPlay(name, mapId, mode),
    onCreatePrivate: (name, mapId, mode) => network.createPrivateMatch(name, mapId, mode),
    onJoinCode: (name, code) => network.joinByCode(name, code),
    onJoinRoomId: (name, roomId) => network.joinById(name, roomId),
    onRefreshRooms: () => network.listPublicRooms(),
    onOpenLoadout: () => {
      loadoutModal.open();
      syncPromptVisibility();
    },
    onOpenSettings: () => {
      settingsPanel.open();
      syncPromptVisibility();
    },
    onUiClick: () => weaponAudio.playUiClick(),
  });

  const touchDetected = isTouchDevice();

  const touchControls = new TouchControls(controlSettings, {
    onLookDelta: (dx, dy) => fpCamera.applyLookDelta(dx, dy, 'touch'),
    onJump: () => {
      if (player.isGrounded) weaponAudio.playJump();
      player.queueJump();
    },
    onReload: () => {
      getActiveWeapon().startReload();
      if (isMultiplayer) network.sendReload();
    },
    onSwitchWeapon: () => swapWeapon(),
    onFireChange: (firing) => {
      isFiring = firing;
    },
    onAdsChange: (aiming) => {
      fpCamera.isAds = aiming;
      getActiveWeapon().isAds = aiming;
    },
  });

  const loadoutModal = new LoadoutModal(
    currentLoadout,
    (updated) => applyLoadout(updated),
    () => syncPromptVisibility()
  );

  const settingsPanel = new SettingsPanel(controlSettings, graphicsConfig, {
    onSettingsChanged: () => {
      syncCameraToActiveWeapon();
      touchControls.applySettings(controlSettings);
      syncPromptVisibility();
    },
    onGraphicsChanged: () => {
      perfManager.applyPreset();
      const prof = perfManager.getProfile();
      for (const w of weapons) w.shellEjectionEnabled = prof.shellEjection;
    },
    onEnterLayoutEdit: () => {
      controlSettings.forceShowTouchControls = true;
      touchControls.setEditMode(true);
    },
    onClose: () => {
      syncPromptVisibility();
    },
  });

  for (const w of weapons) {
    w.shellEjectionEnabled = perfManager.getProfile().shellEjection;
  }

  // Handle Safari iPad tab suspension & WebGL context loss gracefully
  let tabPaused = false;
  document.addEventListener('visibilitychange', () => {
    tabPaused = document.hidden;
    if (tabPaused) {
      isFiring = false;
      input.forward = input.backward = input.left = input.right = false;
    } else {
      lastTime = performance.now();
    }
  });
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    tabPaused = true;
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => {
    tabPaused = false;
    lastTime = performance.now();
  });

  function syncPromptVisibility(): void {
    const anyModalOpen = mainMenu.isOpen || settingsPanel.isOpen || loadoutModal.isOpen;
    const showTouch = touchDetected || controlSettings.forceShowTouchControls;
    touchControls.setVisible(showTouch && !anyModalOpen);
    const shouldShowClickPrompt =
      !showTouch &&
      !anyModalOpen &&
      document.pointerLockElement !== renderer!.domElement;
    playPromptEl.style.display = shouldShowClickPrompt ? 'flex' : 'none';
  }

  syncPromptVisibility();

  settingsBtnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    weaponAudio.playUiClick();
    if (document.pointerLockElement) document.exitPointerLock();
    settingsPanel.open();
    syncPromptVisibility();
  });

  lobbyBtnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    weaponAudio.playUiClick();
    if (document.pointerLockElement) document.exitPointerLock();
    mainMenu.open();
    syncPromptVisibility();
  });

  loadoutBtnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    weaponAudio.playUiClick();
    if (document.pointerLockElement) document.exitPointerLock();
    loadoutModal.open();
    syncPromptVisibility();
  });

  scoreboardBtnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    weaponAudio.playUiClick();
    scoreboardTouchToggle = !scoreboardTouchToggle;
    matchHud.setScoreboardVisible(scoreboardTouchToggle);
  });

  playPromptEl.addEventListener('click', () => {
    if (
      !touchDetected &&
      !controlSettings.forceShowTouchControls &&
      !settingsPanel.isOpen &&
      !mainMenu.isOpen &&
      !loadoutModal.isOpen
    ) {
      renderer.domElement.requestPointerLock();
    }
  });

  document.addEventListener('pointerlockchange', () => syncPromptVisibility());

  document.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === renderer.domElement) {
      fpCamera.applyLookDelta(e.movementX, e.movementY, 'mouse');
    }
  });

  window.addEventListener('mousedown', (e) => {
    if (document.pointerLockElement !== renderer.domElement) return;
    if (e.button === 0) isFiring = true;
    if (e.button === 2) {
      fpCamera.isAds = true;
      getActiveWeapon().isAds = true;
    }
  });

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) isFiring = false;
    if (e.button === 2) {
      fpCamera.isAds = false;
      getActiveWeapon().isAds = false;
    }
  });

  window.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Tab') {
      e.preventDefault();
      if (isMultiplayer) matchHud.setScoreboardVisible(true);
      return;
    }
    switch (e.code) {
      case 'KeyW':
        input.forward = true;
        break;
      case 'KeyS':
        input.backward = true;
        break;
      case 'KeyA':
        input.left = true;
        break;
      case 'KeyD':
        input.right = true;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        input.sprint = true;
        break;
      case 'Space':
        input.jump = true;
        if (player.isGrounded) weaponAudio.playJump();
        player.queueJump();
        break;
      case 'KeyC':
      case 'ControlLeft':
        input.crouch = true;
        break;
      case 'KeyR':
        getActiveWeapon().startReload();
        if (isMultiplayer) network.sendReload();
        break;
      case 'KeyQ':
        swapWeapon();
        break;
      case 'KeyE':
        if (isMultiplayer) network.sendObjectiveAction(true);
        break;
      case 'KeyI':
        getActiveWeapon().triggerInspect();
        break;
      case 'KeyL':
        if (document.pointerLockElement) document.exitPointerLock();
        loadoutModal.open();
        syncPromptVisibility();
        break;
      case 'KeyO':
        if (document.pointerLockElement) document.exitPointerLock();
        settingsPanel.open();
        syncPromptVisibility();
        break;
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'Tab') {
      e.preventDefault();
      matchHud.setScoreboardVisible(false);
      return;
    }
    switch (e.code) {
      case 'KeyW':
        input.forward = false;
        break;
      case 'KeyS':
        input.backward = false;
        break;
      case 'KeyA':
        input.left = false;
        break;
      case 'KeyD':
        input.right = false;
        break;
      case 'ShiftLeft':
      case 'ShiftRight':
        input.sprint = false;
        break;
      case 'Space':
        input.jump = false;
        break;
      case 'KeyC':
      case 'ControlLeft':
        input.crouch = false;
        break;
      case 'KeyE':
        if (isMultiplayer) network.sendObjectiveAction(false);
        break;
    }
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  checkServerHealth();

  let lastTime = performance.now();
  let lastNetSend = 0;

  function animate(now: number): void {
    requestAnimationFrame(animate);
    if (tabPaused) return;
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    if (touchControls.visible) {
      touchControls.applyToInput(input);
    }

    const activeWeapon = getActiveWeapon();
    const canControl =
      !mainMenu.isOpen && !settingsPanel.isOpen && !loadoutModal.isOpen && localAlive;

    if (canControl) {
      player.update(
        dt,
        input,
        fpCamera.yaw,
        characterController,
        activeWeapon.stats.moveSpeedMult
      );
      world.step();

      // Footsteps & landing SFX
      if (!wasGrounded && player.isGrounded) {
        weaponAudio.playLand();
      }
      wasGrounded = player.isGrounded;

      const isMoving = input.forward || input.backward || input.left || input.right;
      if (player.isGrounded && isMoving && !player.isSliding) {
        footstepTimer -= dt;
        if (footstepTimer <= 0) {
          weaponAudio.playFootstep(input.sprint);
          footstepTimer = input.sprint ? 0.3 : 0.44;
        }
      } else {
        footstepTimer = 0.1;
      }
    }

    const pos = player.getPosition();
    fpCamera.update(dt, pos, player.eyeHeight);

    // Solo Bot / Zombies update + health regeneration + solo respawn
    if (!isMultiplayer && offlineBots.mode !== 'practice') {
      if (!localAlive) {
        soloRespawnTimer -= dt;
        if (soloRespawnTimer <= 0) {
          localAlive = true;
          soloHp = 100;
          player.teleport(MAPS[currentMapId].spawns[0]);
          weapons[0].resetAmmo();
          weapons[1].resetAmmo();
          if (offlineBots.mode === 'zombies') {
            offlineBots.start('zombies', currentMapId);
          }
        }
      } else if (soloHp < 100) {
        if (soloRegenDelay > 0) soloRegenDelay -= dt;
        else soloHp = Math.min(100, soloHp + 18 * dt);
      }

      if (!mainMenu.isOpen && !settingsPanel.isOpen && !loadoutModal.isOpen) {
        offlineBots.update(dt, pos, localAlive);
      }
      matchHud.updateSoloHud(
        offlineBots.mode,
        soloHp,
        localAlive,
        offlineBots.soloKills,
        offlineBots.wave,
        offlineBots.getAliveCount()
      );
    }

    if (isFiring && canControl) {
      const targets = isMultiplayer
        ? []
        : offlineBots.mode === 'practice'
          ? worldMap.targetMeshes
          : offlineBots.hitMeshes;

      const { fired, rays, hits } = activeWeapon.tryFire(camera, targets);
      if (fired) {
        const yawKick = (Math.random() - 0.5) * activeWeapon.stats.recoilYaw * 2;
        fpCamera.addRecoil(activeWeapon.stats.recoilPitch, yawKick);

        if (isMultiplayer && rays.length > 0) {
          network.sendFire({
            originX: camera.position.x,
            originY: camera.position.y,
            originZ: camera.position.z,
            dirX: rays[0].dirX,
            dirY: rays[0].dirY,
            dirZ: rays[0].dirZ,
            rays,
            weaponId: getActiveWeaponId(),
          });
        } else if (hits.length > 0) {
          let anyHeadshot = false;
          for (const h of hits) {
            if (!h.object) continue;
            if (offlineBots.mode === 'practice') {
              worldMap.damageTarget(h.object, activeWeapon.stats.damage);
            } else {
              const res = offlineBots.damageMesh(
                h.object,
                activeWeapon.stats.damage,
                activeWeapon.stats.headshotMultiplier
              );
              if (res.isHeadshot) anyHeadshot = true;
            }
          }
          showHitmarker(anyHeadshot);
        }
      }
    }

    for (const w of weapons) w.update(dt);
    worldMap.update(dt);
    remotePlayers.update(dt);

    if (isMultiplayer && localAlive && now - lastNetSend >= 50) {
      lastNetSend = now;
      network.sendMove(
        pos.x,
        pos.y,
        pos.z,
        fpCamera.yaw,
        fpCamera.pitch,
        player.isCrouching
      );
    }

    ammoHudEl.textContent = activeWeapon.isReloading
      ? `${activeWeapon.stats.name}: RELOADING...`
      : `${activeWeapon.stats.name}: ${activeWeapon.ammoInMag} / ${activeWeapon.reserveAmmo}`;

    renderer!.render(scene, camera);

    if (perfManager.recordFrame(now)) {
      fpsStatusEl.textContent = perfManager.getTelemetrySummary();
    }
  }

  requestAnimationFrame(animate);
}

main();
