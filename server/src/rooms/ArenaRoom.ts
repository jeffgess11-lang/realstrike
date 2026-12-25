import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import colyseus, { type Client } from 'colyseus';
import {
  ARENA_BOXES,
  type ArenaBox,
  computeWeaponStats,
  type EquipLoadoutMessage,
  type EquippedAttachments,
  type FireMessage,
  GAME_MODES,
  type GameMode,
  type MapId,
  MAPS,
  MAX_PLAYERS_PER_ROOM,
  type MoveMessage,
  type ObjectiveActionMessage,
  PLAYER_MAX_HP,
  RESPAWN_DELAY_MS,
  SHARED_WEAPONS,
  type Vec3,
  type WeaponId,
} from '@realstrike/shared';
import { ArenaRoomState, ObjectiveSchema, PlayerSchema } from './ArenaState.js';
import { validateHitscan } from '../validation/HitValidator.js';

const { Room } = colyseus;
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const SND_BOMB_FUSE_SEC = 35;
const SND_PLANT_SEC = 3.0;
const SND_DEFUSE_SEC = 4.0;
const DOM_CAPTURE_RATE_PER_SEC = 34; // ~3s solo capture

function loadMapCollisionBoxes(mapId: MapId): ArenaBox[] {
  if (mapId === 'arena') return ARENA_BOXES;
  const colPath = path.resolve(
    __dirname,
    '..',
    '..',
    '..',
    'blender',
    'exports',
    `${mapId}_collision.json`
  );
  try {
    if (fs.existsSync(colPath)) {
      const data = JSON.parse(fs.readFileSync(colPath, 'utf-8')) as {
        boxes: Array<{ x: number; y: number; z: number; w: number; h: number; d: number }>;
      };
      return data.boxes.map((b) => ({ ...b, color: 0x334155 }));
    }
  } catch (err) {
    console.warn(`[ArenaRoom] Failed loading collision for ${mapId}:`, err);
  }
  return [];
}

interface JoinOptions {
  name?: string;
  isPrivate?: boolean;
  roomCode?: string;
  mapId?: MapId;
  mode?: GameMode;
}

interface ServerWeaponState {
  primaryId: WeaponId;
  secondaryId: WeaponId;
  weaponId: WeaponId;
  attachments: Partial<Record<WeaponId, EquippedAttachments>>;
  ammo: Partial<Record<WeaponId, number>>;
  reserve: Partial<Record<WeaponId, number>>;
  lastFireMs: number;
  reloadingUntilMs: number;
  lastMoveMs: number;
  objectiveActionActive: boolean;
  damageContributors: Map<string, number>;
}

function isValidWeaponId(id: unknown): id is WeaponId {
  return typeof id === 'string' && id in SHARED_WEAPONS;
}

function isValidMode(mode: unknown): mode is GameMode {
  return typeof mode === 'string' && mode in GAME_MODES;
}

export class ArenaRoom extends Room<ArenaRoomState> {
  private serverMeta = new Map<string, ServerWeaponState>();
  private respawnTimers = new Map<string, NodeJS.Timeout>();
  private matchRestartTimer?: NodeJS.Timeout;
  private roundNextTimer?: NodeJS.Timeout;
  private mapId: MapId = 'arena';
  private gameMode: GameMode = 'ffa';
  private worldBoxes: ArenaBox[] = ARENA_BOXES;
  private domTickAccumSec = 0;

  onCreate(options: JoinOptions): void {
    this.maxClients = MAX_PLAYERS_PER_ROOM;
    this.setState(new ArenaRoomState());

    this.mapId = options.mapId && options.mapId in MAPS ? options.mapId : 'arena';
    this.gameMode = isValidMode(options.mode) ? options.mode : 'ffa';
    const modeDef = GAME_MODES[this.gameMode];

    this.worldBoxes = loadMapCollisionBoxes(this.mapId);
    this.state.mapId = this.mapId;
    this.state.mode = this.gameMode;
    this.state.scoreLimit = modeDef.scoreLimit;
    this.state.timeRemaining = modeDef.durationSeconds;
    this.state.isPrivate = Boolean(options.isPrivate);
    this.state.roomCode =
      options.roomCode?.trim().toUpperCase() ||
      Math.random().toString(36).substring(2, 7).toUpperCase();

    this.initObjectives();

    this.setMetadata({
      isPrivate: this.state.isPrivate,
      roomCode: this.state.roomCode,
      mode: this.state.mode,
      mapId: this.state.mapId,
      phase: this.state.phase,
    });

    this.onMessage('move', (client, msg: MoveMessage) => {
      this.handleMove(client, msg);
    });

    this.onMessage('fire', (client, msg: FireMessage) => {
      this.handleFire(client, msg);
    });

    this.onMessage('reload', (client) => {
      this.handleReload(client);
    });

    this.onMessage('switch_weapon', (client, msg: { weaponId: WeaponId }) => {
      const player = this.state.players.get(client.sessionId);
      const meta = this.serverMeta.get(client.sessionId);
      if (!player || !meta || !player.alive) return;
      if (isValidWeaponId(msg.weaponId)) {
        meta.weaponId = msg.weaponId;
        meta.reloadingUntilMs = 0;
        player.weaponId = msg.weaponId;
      }
    });

    this.onMessage('equip_loadout', (client, msg: EquipLoadoutMessage) => {
      const player = this.state.players.get(client.sessionId);
      const meta = this.serverMeta.get(client.sessionId);
      if (!player || !meta) return;

      const primaryId: WeaponId = isValidWeaponId(msg.primaryId) ? msg.primaryId : 'm4a1';
      const secondaryId: WeaponId = isValidWeaponId(msg.secondaryId) ? msg.secondaryId : 'p226';
      meta.primaryId = primaryId;
      meta.secondaryId = secondaryId;
      meta.attachments = msg.attachments ?? {};
      meta.weaponId = primaryId;
      meta.reloadingUntilMs = 0;

      const pStats = computeWeaponStats(primaryId, meta.attachments[primaryId]);
      const sStats = computeWeaponStats(secondaryId, meta.attachments[secondaryId]);
      meta.ammo[primaryId] = pStats.magSize;
      meta.reserve[primaryId] = pStats.reserveMax;
      meta.ammo[secondaryId] = sStats.magSize;
      meta.reserve[secondaryId] = sStats.reserveMax;
      player.weaponId = primaryId;
    });

    this.onMessage('objective_action', (client, msg: ObjectiveActionMessage) => {
      const meta = this.serverMeta.get(client.sessionId);
      if (meta) {
        meta.objectiveActionActive = Boolean(msg?.active);
      }
    });

    this.onMessage('ping', (client, msg: { t: number; rtt?: number }) => {
      const player = this.state.players.get(client.sessionId);
      if (player && typeof msg.rtt === 'number' && Number.isFinite(msg.rtt)) {
        player.pingMs = Math.max(0, Math.min(999, Math.round(msg.rtt)));
      }
      client.send('pong', { t: msg.t });
    });

    this.setSimulationInterval((deltaMs) => this.updateMatch(deltaMs), 100);
    console.log(
      `[ArenaRoom] Created ${this.roomId} (mode=${this.gameMode}, map=${this.mapId}, code=${this.state.roomCode})`
    );
  }

  private initObjectives(): void {
    this.state.objectives.clear();
    const mapDef = MAPS[this.mapId];
    const list =
      this.gameMode === 'domination'
        ? mapDef.dominationPoints
        : this.gameMode === 'snd'
          ? mapDef.bombSites
          : [];

    for (const pt of list) {
      const obj = new ObjectiveSchema();
      obj.id = pt.id;
      obj.label = pt.label;
      obj.x = pt.x;
      obj.y = pt.y;
      obj.z = pt.z;
      obj.radius = pt.radius;
      obj.ownerTeam = 0;
      obj.progress = 0;
      obj.contested = false;
      this.state.objectives.push(obj);
    }
  }

  private assignTeam(): number {
    if (!GAME_MODES[this.gameMode].teamBased) return 0;
    let t1 = 0;
    let t2 = 0;
    for (const [, p] of this.state.players) {
      if (p.team === 1) t1++;
      else if (p.team === 2) t2++;
    }
    return t1 <= t2 ? 1 : 2;
  }

  onJoin(client: Client, options: JoinOptions): void {
    const player = new PlayerSchema();
    player.id = client.sessionId;
    const rawName = (options.name ?? '').trim().slice(0, 16);
    player.name = rawName || `Operator-${client.sessionId.slice(0, 4)}`;
    player.team = this.assignTeam();

    const spawn = this.pickSpawnPoint(player.team);
    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.hp = PLAYER_MAX_HP;
    player.alive = true;
    player.weaponId = 'm4a1';

    this.state.players.set(client.sessionId, player);
    this.serverMeta.set(client.sessionId, {
      primaryId: 'm4a1',
      secondaryId: 'p226',
      weaponId: 'm4a1',
      attachments: {},
      ammo: {
        m4a1: SHARED_WEAPONS.m4a1.magSize,
        p226: SHARED_WEAPONS.p226.magSize,
      },
      reserve: {
        m4a1: SHARED_WEAPONS.m4a1.reserveMax,
        p226: SHARED_WEAPONS.p226.reserveMax,
      },
      lastFireMs: 0,
      reloadingUntilMs: 0,
      lastMoveMs: Date.now(),
      objectiveActionActive: false,
      damageContributors: new Map(),
    });

    console.log(
      `[ArenaRoom:${this.roomId}] ${player.name} (${client.sessionId}, team=${player.team}) joined`
    );
  }

  async onLeave(client: Client, consented?: boolean): Promise<void> {
    const player = this.state.players.get(client.sessionId);
    if (!consented && player) {
      try {
        await this.allowReconnection(client, 15);
        return;
      } catch {
        // Reconnection window expired
      }
    }

    const timer = this.respawnTimers.get(client.sessionId);
    if (timer) {
      clearTimeout(timer);
      this.respawnTimers.delete(client.sessionId);
    }

    this.state.players.delete(client.sessionId);
    this.serverMeta.delete(client.sessionId);
    if (this.gameMode === 'snd' && this.state.phase === 'playing') {
      this.checkSndEliminationWin();
    }
    console.log(`[ArenaRoom:${this.roomId}] ${client.sessionId} left`);
  }

  onDispose(): void {
    for (const timer of this.respawnTimers.values()) {
      clearTimeout(timer);
    }
    this.respawnTimers.clear();
    if (this.matchRestartTimer) clearTimeout(this.matchRestartTimer);
    if (this.roundNextTimer) clearTimeout(this.roundNextTimer);
  }

  private pickSpawnPoint(team: number): Vec3 {
    const mapDef = MAPS[this.mapId];
    const spawns =
      team === 1
        ? mapDef.team1Spawns
        : team === 2
          ? mapDef.team2Spawns
          : mapDef.spawns;
    let bestSpawn = spawns[0];
    let bestMinDist = -1;

    for (const sp of spawns) {
      let minDist = Infinity;
      for (const [, p] of this.state.players) {
        if (!p.alive) continue;
        if (team !== 0 && p.team === team) continue;
        const d = Math.hypot(p.x - sp.x, p.z - sp.z);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestSpawn = sp;
      }
    }

    return { ...bestSpawn };
  }

  private handleMove(client: Client, msg: MoveMessage): void {
    const player = this.state.players.get(client.sessionId);
    const meta = this.serverMeta.get(client.sessionId);
    if (!player || !meta || !player.alive || this.state.phase !== 'playing') return;

    if (
      !Number.isFinite(msg.x) ||
      !Number.isFinite(msg.y) ||
      !Number.isFinite(msg.z) ||
      !Number.isFinite(msg.yaw) ||
      !Number.isFinite(msg.pitch)
    ) {
      return;
    }

    const bounds = MAPS[this.mapId].bounds;
    const clampedX = Math.max(bounds.minX, Math.min(bounds.maxX, msg.x));
    const clampedY = Math.max(0.5, Math.min(12, msg.y));
    const clampedZ = Math.max(bounds.minZ, Math.min(bounds.maxZ, msg.z));

    const now = Date.now();
    const dtSec = Math.max(0.02, (now - meta.lastMoveMs) / 1000);
    meta.lastMoveMs = now;

    const dist = Math.hypot(clampedX - player.x, clampedZ - player.z);
    const maxAllowedDist = 18 * dtSec + 2.5;
    if (dist <= maxAllowedDist) {
      player.x = clampedX;
      player.y = clampedY;
      player.z = clampedZ;
    } else {
      client.send('respawn', { x: player.x, y: player.y, z: player.z });
    }

    player.yaw = msg.yaw;
    player.pitch = Math.max(-1.55, Math.min(1.55, msg.pitch));
    player.crouching = Boolean(msg.crouching);
  }

  private handleReload(client: Client): void {
    const player = this.state.players.get(client.sessionId);
    const meta = this.serverMeta.get(client.sessionId);
    if (!player || !meta || !player.alive) return;

    const weapon = computeWeaponStats(meta.weaponId, meta.attachments[meta.weaponId]);
    const now = Date.now();
    if (now < meta.reloadingUntilMs) return;

    const curAmmo = meta.ammo[meta.weaponId] ?? weapon.magSize;
    const curReserve = meta.reserve[meta.weaponId] ?? weapon.reserveMax;
    if (curAmmo >= weapon.magSize || curReserve <= 0) return;

    meta.reloadingUntilMs = now + weapon.reloadTime * 1000;
    setTimeout(() => {
      const currentMeta = this.serverMeta.get(client.sessionId);
      if (!currentMeta) return;
      const wAmmo = currentMeta.ammo[weapon.id] ?? 0;
      const wReserve = currentMeta.reserve[weapon.id] ?? 0;
      const needed = weapon.magSize - wAmmo;
      const toLoad = Math.min(needed, wReserve);
      currentMeta.ammo[weapon.id] = wAmmo + toLoad;
      currentMeta.reserve[weapon.id] = wReserve - toLoad;
    }, weapon.reloadTime * 1000);
  }

  private handleFire(client: Client, msg: FireMessage): void {
    const shooter = this.state.players.get(client.sessionId);
    const meta = this.serverMeta.get(client.sessionId);
    if (!shooter || !meta || !shooter.alive || this.state.phase !== 'playing') return;

    const weaponId: WeaponId = isValidWeaponId(msg.weaponId) ? msg.weaponId : meta.weaponId;
    const weapon = computeWeaponStats(weaponId, meta.attachments[weaponId]);

    const now = Date.now();
    if (now < meta.reloadingUntilMs) return;
    const minIntervalMs = (60 / weapon.fireRateRpm) * 850;
    if (now - meta.lastFireMs < minIntervalMs) return;

    const curAmmo = meta.ammo[weaponId] ?? weapon.magSize;
    if (curAmmo <= 0) return;

    meta.lastFireMs = now;
    meta.ammo[weaponId] = curAmmo - 1;

    const eyePos: Vec3 = {
      x: shooter.x,
      y: shooter.y + (shooter.crouching ? 0.15 : 0.75),
      z: shooter.z,
    };
    const originDist = Math.hypot(
      msg.originX - eyePos.x,
      msg.originY - eyePos.y,
      msg.originZ - eyePos.z
    );
    const safeOrigin: Vec3 =
      originDist <= 2.2
        ? { x: msg.originX, y: msg.originY, z: msg.originZ }
        : eyePos;

    const rays =
      msg.rays && msg.rays.length > 0
        ? msg.rays.slice(0, weapon.pellets)
        : [{ dirX: msg.dirX, dirY: msg.dirY, dirZ: msg.dirZ }];

    const hitTotals = new Map<string, { damage: number; isHeadshot: boolean }>();

    for (const r of rays) {
      const hit = validateHitscan(
        client.sessionId,
        safeOrigin,
        { x: r.dirX, y: r.dirY, z: r.dirZ },
        weapon,
        this.state.players.entries(),
        this.worldBoxes
      );
      if (!hit) continue;

      // Disable friendly fire in team-based modes
      const candidate = this.state.players.get(hit.victimId);
      if (
        candidate &&
        GAME_MODES[this.gameMode].teamBased &&
        candidate.team === shooter.team
      ) {
        continue;
      }

      const prev = hitTotals.get(hit.victimId) ?? { damage: 0, isHeadshot: false };
      prev.damage += hit.damage;
      prev.isHeadshot = prev.isHeadshot || hit.isHeadshot;
      hitTotals.set(hit.victimId, prev);
    }

    for (const [victimId, total] of hitTotals) {
      const victim = this.state.players.get(victimId);
      const victimMeta = this.serverMeta.get(victimId);
      if (!victim || !victim.alive || !victimMeta) continue;

      victim.hp = Math.max(0, victim.hp - total.damage);
      victimMeta.damageContributors.set(client.sessionId, now);

      const eliminated = victim.hp <= 0;
      client.send('hit_confirm', {
        victimId: victim.id,
        damage: total.damage,
        isHeadshot: total.isHeadshot,
        eliminated,
      });

      const victimClient = this.clients.find((c) => c.sessionId === victim.id);
      victimClient?.send('damaged', {
        attackerId: shooter.id,
        damage: total.damage,
        hp: victim.hp,
      });

      if (eliminated) {
        this.handleElimination(shooter, victim, victimMeta, weaponId, total.isHeadshot);
      }
    }
  }

  private handleElimination(
    killer: PlayerSchema,
    victim: PlayerSchema,
    victimMeta: ServerWeaponState,
    weaponId: WeaponId,
    isHeadshot: boolean
  ): void {
    victim.alive = false;
    victim.deaths++;
    victimMeta.objectiveActionActive = false;

    killer.kills++;
    killer.score += isHeadshot ? 125 : 100;

    const now = Date.now();
    for (const [contributorId, hitTime] of victimMeta.damageContributors) {
      if (contributorId !== killer.id && now - hitTime <= 6000) {
        const ally = this.state.players.get(contributorId);
        if (ally) {
          ally.assists++;
          ally.score += 50;
        }
      }
    }
    victimMeta.damageContributors.clear();

    this.broadcast('killfeed', {
      killerId: killer.id,
      killerName: killer.name,
      victimId: victim.id,
      victimName: victim.name,
      weaponId,
      isHeadshot,
    });

    if (this.gameMode === 'ffa') {
      if (killer.kills >= this.state.scoreLimit) {
        this.endMatch(killer.id, killer.name, 'score_limit');
        return;
      }
    } else if (this.gameMode === 'tdm') {
      if (killer.team === 1) this.state.team1Score++;
      else if (killer.team === 2) this.state.team2Score++;

      if (this.state.team1Score >= this.state.scoreLimit) {
        this.endMatch('', 'Team Alpha', 'score_limit', 1);
        return;
      }
      if (this.state.team2Score >= this.state.scoreLimit) {
        this.endMatch('', 'Team Bravo', 'score_limit', 2);
        return;
      }
    } else if (this.gameMode === 'snd') {
      // No mid-round respawn in Search & Destroy
      this.checkSndEliminationWin();
      return;
    }

    const existingTimer = this.respawnTimers.get(victim.id);
    if (existingTimer) clearTimeout(existingTimer);

    const timer = setTimeout(() => {
      this.respawnPlayer(victim.id);
    }, RESPAWN_DELAY_MS);
    this.respawnTimers.set(victim.id, timer);
  }

  private respawnPlayer(sessionId: string): void {
    const player = this.state.players.get(sessionId);
    const meta = this.serverMeta.get(sessionId);
    if (!player || !meta || this.state.phase !== 'playing') return;

    const spawn = this.pickSpawnPoint(player.team);
    player.x = spawn.x;
    player.y = spawn.y;
    player.z = spawn.z;
    player.hp = PLAYER_MAX_HP;
    player.alive = true;

    const pStats = computeWeaponStats(meta.primaryId, meta.attachments[meta.primaryId]);
    const sStats = computeWeaponStats(meta.secondaryId, meta.attachments[meta.secondaryId]);
    meta.ammo[meta.primaryId] = pStats.magSize;
    meta.reserve[meta.primaryId] = pStats.reserveMax;
    meta.ammo[meta.secondaryId] = sStats.magSize;
    meta.reserve[meta.secondaryId] = sStats.reserveMax;
    meta.reloadingUntilMs = 0;
    meta.objectiveActionActive = false;

    const client = this.clients.find((c) => c.sessionId === sessionId);
    client?.send('respawn', spawn);
  }

  private updateMatch(deltaMs: number): void {
    if (this.state.phase !== 'playing') return;
    if (this.state.players.size === 0) return;

    const dtSec = deltaMs / 1000;

    if (this.gameMode === 'domination') {
      this.updateDomination(dtSec);
    } else if (this.gameMode === 'snd') {
      this.updateSearchAndDestroy(dtSec);
    }

    if (this.state.phase !== 'playing') return;

    // In S&D, if the bomb is planted, bombTimer governs the round instead of timeRemaining
    if (this.gameMode === 'snd' && this.state.bombState === 'planted') {
      return;
    }

    this.state.timeRemaining = Math.max(0, this.state.timeRemaining - dtSec);
    if (this.state.timeRemaining <= 0) {
      if (this.gameMode === 'snd') {
        this.endSndRound(2, 'time_expired');
      } else if (GAME_MODES[this.gameMode].teamBased) {
        if (this.state.team1Score >= this.state.team2Score) {
          this.endMatch('', 'Team Alpha', 'time_limit', 1);
        } else {
          this.endMatch('', 'Team Bravo', 'time_limit', 2);
        }
      } else {
        let leader: PlayerSchema | null = null;
        for (const [, p] of this.state.players) {
          if (!leader || p.score > leader.score || p.kills > leader.kills) {
            leader = p;
          }
        }
        this.endMatch(leader?.id ?? '', leader?.name ?? 'No Winner', 'time_limit');
      }
    }
  }

  private updateDomination(dtSec: number): void {
    for (const obj of this.state.objectives) {
      let t1Count = 0;
      let t2Count = 0;
      const t1Players: PlayerSchema[] = [];
      const t2Players: PlayerSchema[] = [];

      for (const [, p] of this.state.players) {
        if (!p.alive) continue;
        const d = Math.hypot(p.x - obj.x, p.z - obj.z);
        if (d <= obj.radius) {
          if (p.team === 1) {
            t1Count++;
            t1Players.push(p);
          } else if (p.team === 2) {
            t2Count++;
            t2Players.push(p);
          }
        }
      }

      obj.contested = t1Count > 0 && t2Count > 0;
      if (obj.contested) continue;

      if (t1Count > 0 && obj.progress < 100) {
        const prevOwner = obj.ownerTeam;
        obj.progress = Math.min(100, obj.progress + DOM_CAPTURE_RATE_PER_SEC * dtSec * Math.min(2, t1Count));
        if (obj.progress >= 100 && prevOwner !== 1) {
          obj.ownerTeam = 1;
          for (const p of t1Players) p.score += 150;
        }
      } else if (t2Count > 0 && obj.progress > -100) {
        const prevOwner = obj.ownerTeam;
        obj.progress = Math.max(-100, obj.progress - DOM_CAPTURE_RATE_PER_SEC * dtSec * Math.min(2, t2Count));
        if (obj.progress <= -100 && prevOwner !== 2) {
          obj.ownerTeam = 2;
          for (const p of t2Players) p.score += 150;
        }
      }
    }

    // Award 1 point per owned capture zone every 1.0 second
    this.domTickAccumSec += dtSec;
    if (this.domTickAccumSec >= 1.0) {
      this.domTickAccumSec -= 1.0;
      for (const obj of this.state.objectives) {
        if (obj.ownerTeam === 1) this.state.team1Score++;
        else if (obj.ownerTeam === 2) this.state.team2Score++;
      }

      if (this.state.team1Score >= this.state.scoreLimit) {
        this.endMatch('', 'Team Alpha', 'score_limit', 1);
      } else if (this.state.team2Score >= this.state.scoreLimit) {
        this.endMatch('', 'Team Bravo', 'score_limit', 2);
      }
    }
  }

  private updateSearchAndDestroy(dtSec: number): void {
    if (this.state.bombState === 'none') {
      let planter: { player: PlayerSchema; siteId: string } | null = null;
      for (const [id, p] of this.state.players) {
        if (!p.alive || p.team !== 1) continue;
        const meta = this.serverMeta.get(id);
        if (!meta?.objectiveActionActive) continue;
        for (const site of this.state.objectives) {
          if (Math.hypot(p.x - site.x, p.z - site.z) <= site.radius) {
            planter = { player: p, siteId: site.id };
            break;
          }
        }
        if (planter) break;
      }

      if (planter) {
        this.state.bombActionProgress = Math.min(
          1,
          this.state.bombActionProgress + dtSec / SND_PLANT_SEC
        );
        if (this.state.bombActionProgress >= 1) {
          this.state.bombState = 'planted';
          this.state.bombSite = planter.siteId;
          this.state.bombTimer = SND_BOMB_FUSE_SEC;
          this.state.bombActionProgress = 0;
          planter.player.score += 200;
          const obj = this.state.objectives.find((o) => o.id === planter!.siteId);
          if (obj) obj.ownerTeam = 1;
        }
      } else {
        this.state.bombActionProgress = 0;
      }
    } else if (this.state.bombState === 'planted') {
      this.state.bombTimer = Math.max(0, this.state.bombTimer - dtSec);
      if (this.state.bombTimer <= 0) {
        this.state.bombState = 'detonated';
        this.endSndRound(1, 'bomb_detonated');
        return;
      }

      const site = this.state.objectives.find((o) => o.id === this.state.bombSite);
      let defuser: PlayerSchema | null = null;
      if (site) {
        for (const [id, p] of this.state.players) {
          if (!p.alive || p.team !== 2) continue;
          const meta = this.serverMeta.get(id);
          if (!meta?.objectiveActionActive) continue;
          if (Math.hypot(p.x - site.x, p.z - site.z) <= site.radius) {
            defuser = p;
            break;
          }
        }
      }

      if (defuser) {
        this.state.bombActionProgress = Math.min(
          1,
          this.state.bombActionProgress + dtSec / SND_DEFUSE_SEC
        );
        if (this.state.bombActionProgress >= 1) {
          this.state.bombState = 'defused';
          this.state.bombActionProgress = 0;
          defuser.score += 250;
          this.endSndRound(2, 'bomb_defused');
        }
      } else {
        this.state.bombActionProgress = 0;
      }
    }
  }

  private checkSndEliminationWin(): void {
    let t1Total = 0;
    let t2Total = 0;
    let t1Alive = 0;
    let t2Alive = 0;
    for (const [, p] of this.state.players) {
      if (p.team === 1) {
        t1Total++;
        if (p.alive) t1Alive++;
      } else if (p.team === 2) {
        t2Total++;
        if (p.alive) t2Alive++;
      }
    }
    if (t1Total === 0 || t2Total === 0) return;

    if (t2Alive === 0) {
      this.endSndRound(1, 'eliminated');
    } else if (t1Alive === 0 && this.state.bombState !== 'planted') {
      this.endSndRound(2, 'eliminated');
    }
  }

  private endSndRound(
    winnerTeam: number,
    reason: 'eliminated' | 'bomb_detonated' | 'bomb_defused' | 'time_expired'
  ): void {
    if (this.state.phase !== 'playing') return;
    this.state.phase = 'round_over';

    if (winnerTeam === 1) this.state.team1Score++;
    else if (winnerTeam === 2) this.state.team2Score++;

    this.broadcast('round_over', {
      roundNumber: this.state.roundNumber,
      winnerTeam,
      reason,
    });

    if (this.state.team1Score >= this.state.scoreLimit) {
      this.endMatch('', 'Team Alpha (Attackers)', 'score_limit', 1);
      return;
    }
    if (this.state.team2Score >= this.state.scoreLimit) {
      this.endMatch('', 'Team Bravo (Defenders)', 'score_limit', 2);
      return;
    }

    this.roundNextTimer = setTimeout(() => {
      this.startNextSndRound();
    }, 4000);
  }

  private startNextSndRound(): void {
    this.state.roundNumber++;
    this.state.phase = 'playing';
    this.state.timeRemaining = GAME_MODES.snd.durationSeconds;
    this.state.bombState = 'none';
    this.state.bombSite = '';
    this.state.bombTimer = 0;
    this.state.bombActionProgress = 0;
    this.initObjectives();

    for (const [id] of this.state.players) {
      this.respawnPlayer(id);
    }
  }

  private endMatch(
    winnerId: string,
    winnerName: string,
    reason: 'score_limit' | 'time_limit',
    winnerTeam?: number
  ): void {
    if (this.state.phase === 'ended') return;
    this.state.phase = 'ended';
    this.broadcast('match_over', { winnerId, winnerName, winnerTeam, reason });

    this.matchRestartTimer = setTimeout(() => {
      this.resetMatch();
    }, 8000);
  }

  private resetMatch(): void {
    this.state.phase = 'playing';
    this.state.timeRemaining = GAME_MODES[this.gameMode].durationSeconds;
    this.state.team1Score = 0;
    this.state.team2Score = 0;
    this.state.roundNumber = 1;
    this.state.bombState = 'none';
    this.state.bombSite = '';
    this.state.bombTimer = 0;
    this.state.bombActionProgress = 0;
    this.domTickAccumSec = 0;
    this.initObjectives();

    for (const [id, p] of this.state.players) {
      p.kills = 0;
      p.deaths = 0;
      p.assists = 0;
      p.score = 0;
      this.respawnPlayer(id);
    }
  }
}
