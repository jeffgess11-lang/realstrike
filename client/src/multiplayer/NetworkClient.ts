import { Client, type Room } from 'colyseus.js';
import type {
  DamagedMessage,
  EquipLoadoutMessage,
  FireMessage,
  GameMode,
  HitConfirmMessage,
  KillfeedMessage,
  MapId,
  MatchOverMessage,
  MoveMessage,
  PublicRoomSummary,
  RoundOverMessage,
  Vec3,
  WeaponId,
} from '@realstrike/shared';

export interface RemotePlayerSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  hp: number;
  alive: boolean;
  crouching: boolean;
  weaponId: WeaponId;
  kills: number;
  deaths: number;
  assists: number;
  score: number;
  pingMs: number;
  team: number;
}

export interface ObjectiveSnapshot {
  id: string;
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  ownerTeam: number;
  progress: number;
  contested: boolean;
}

export interface RoomStateSnapshot {
  phase: string;
  timeRemaining: number;
  scoreLimit: number;
  mode: GameMode;
  mapId: MapId;
  roomCode: string;
  isPrivate: boolean;
  team1Score: number;
  team2Score: number;
  roundNumber: number;
  bombState: string;
  bombSite: string;
  bombTimer: number;
  bombActionProgress: number;
  players: Map<string, RemotePlayerSnapshot>;
  objectives: ObjectiveSnapshot[];
}

export interface NetworkCallbacks {
  onJoined: (sessionId: string, roomCode: string, isPrivate: boolean, mapId: MapId) => void;
  onDisconnected: (reason: string) => void;
  onPlayerAdded: (player: RemotePlayerSnapshot) => void;
  onPlayerUpdated: (player: RemotePlayerSnapshot) => void;
  onPlayerRemoved: (id: string) => void;
  onHitConfirm: (msg: HitConfirmMessage) => void;
  onDamaged: (msg: DamagedMessage) => void;
  onKillfeed: (msg: KillfeedMessage) => void;
  onRoundOver: (msg: RoundOverMessage) => void;
  onMatchOver: (msg: MatchOverMessage) => void;
  onRespawn: (pos: Vec3) => void;
  onStateTick: (state: RoomStateSnapshot) => void;
}

export class NetworkClient {
  private readonly httpBase: string;
  private readonly wsBase: string;
  private readonly client: Client;
  private room: Room<any> | null = null;
  private pingTimer?: number;
  private moveSeq = 0;
  public pingMs = 0;
  public sessionId = '';

  constructor(private readonly callbacks: NetworkCallbacks) {
    const envUrl = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_SERVER_URL;
    if (envUrl) {
      const clean = envUrl.replace(/\/+$/, '');
      this.httpBase = clean;
      this.wsBase = clean.replace(/^http/i, 'ws');
    } else if (window.location.port === '5173') {
      const host = window.location.hostname || 'localhost';
      const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.httpBase = `${proto}//${host}:2567`;
      this.wsBase = `${wsProto}//${host}:2567`;
    } else {
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      this.httpBase = window.location.origin;
      this.wsBase = `${wsProto}//${window.location.host}`;
    }
    this.client = new Client(this.wsBase);
  }

  public isConnected(): boolean {
    return this.room !== null;
  }

  public async listPublicRooms(): Promise<PublicRoomSummary[]> {
    const res = await fetch(`${this.httpBase}/api/rooms`);
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms: PublicRoomSummary[] };
    return data.rooms ?? [];
  }

  public async quickPlay(name: string, mapId: MapId, mode: GameMode): Promise<void> {
    await this.leave();
    const room = await this.client.joinOrCreate('arena', {
      name,
      isPrivate: false,
      mapId,
      mode,
    });
    this.attachRoom(room);
  }

  public async createPrivateMatch(name: string, mapId: MapId, mode: GameMode): Promise<void> {
    await this.leave();
    const code = Math.random().toString(36).substring(2, 7).toUpperCase();
    const room = await this.client.create('arena', {
      name,
      isPrivate: true,
      roomCode: code,
      mapId,
      mode,
    });
    this.attachRoom(room);
  }

  public async joinByCode(name: string, code: string): Promise<void> {
    const res = await fetch(
      `${this.httpBase}/api/rooms/by-code/${encodeURIComponent(code.trim().toUpperCase())}`
    );
    if (!res.ok) {
      throw new Error('Room code not found');
    }
    const data = (await res.json()) as { roomId: string };
    await this.joinById(name, data.roomId);
  }

  public async joinById(name: string, roomId: string): Promise<void> {
    await this.leave();
    const room = await this.client.joinById(roomId, { name });
    this.attachRoom(room);
  }

  public async leave(): Promise<void> {
    if (this.pingTimer) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = undefined;
    }
    if (this.room) {
      const r = this.room;
      this.room = null;
      await r.leave(true);
    }
  }

  public sendMove(
    x: number,
    y: number,
    z: number,
    yaw: number,
    pitch: number,
    crouching: boolean
  ): void {
    if (!this.room) return;
    const msg: MoveMessage = {
      x,
      y,
      z,
      yaw,
      pitch,
      crouching,
      seq: ++this.moveSeq,
    };
    this.room.send('move', msg);
  }

  public sendFire(msg: FireMessage): void {
    this.room?.send('fire', msg);
  }

  public sendReload(): void {
    this.room?.send('reload', {});
  }

  public sendSwitchWeapon(weaponId: WeaponId): void {
    this.room?.send('switch_weapon', { weaponId });
  }

  public sendLoadout(msg: EquipLoadoutMessage): void {
    this.room?.send('equip_loadout', msg);
  }

  public sendObjectiveAction(active: boolean): void {
    this.room?.send('objective_action', { active });
  }

  private attachRoom(room: Room<any>): void {
    this.room = room;
    this.sessionId = room.sessionId;

    const toSnapshot = (p: any, id: string): RemotePlayerSnapshot => ({
      id,
      name: p.name ?? 'Operator',
      x: p.x ?? 0,
      y: p.y ?? 2,
      z: p.z ?? 0,
      yaw: p.yaw ?? 0,
      pitch: p.pitch ?? 0,
      hp: p.hp ?? 100,
      alive: p.alive ?? true,
      crouching: p.crouching ?? false,
      weaponId: (p.weaponId as WeaponId) ?? 'rifle',
      kills: p.kills ?? 0,
      deaths: p.deaths ?? 0,
      assists: p.assists ?? 0,
      score: p.score ?? 0,
      pingMs: p.pingMs ?? 0,
      team: p.team ?? 0,
    });

    let notifiedJoin = false;

    room.onStateChange((state: any) => {
      const mapId: MapId = state.mapId === 'monroe_108_w_elm' ? 'monroe_108_w_elm' : 'arena';
      if (!notifiedJoin) {
        notifiedJoin = true;
        this.callbacks.onJoined(
          room.sessionId,
          state.roomCode ?? '',
          Boolean(state.isPrivate),
          mapId
        );
      }

      const playersMap = new Map<string, RemotePlayerSnapshot>();
      if (state.players && typeof state.players.forEach === 'function') {
        state.players.forEach((p: any, key: string) => {
          playersMap.set(key, toSnapshot(p, key));
        });
      }

      const objectives: ObjectiveSnapshot[] = [];
      if (state.objectives && typeof state.objectives.forEach === 'function') {
        state.objectives.forEach((o: any) => {
          objectives.push({
            id: o.id ?? 'A',
            label: o.label ?? 'Point',
            x: o.x ?? 0,
            y: o.y ?? 0,
            z: o.z ?? 0,
            radius: o.radius ?? 5,
            ownerTeam: o.ownerTeam ?? 0,
            progress: o.progress ?? 0,
            contested: Boolean(o.contested),
          });
        });
      }

      this.callbacks.onStateTick({
        phase: state.phase ?? 'playing',
        timeRemaining: state.timeRemaining ?? 300,
        scoreLimit: state.scoreLimit ?? 15,
        mode: (state.mode as GameMode) ?? 'ffa',
        mapId,
        roomCode: state.roomCode ?? '',
        isPrivate: Boolean(state.isPrivate),
        team1Score: state.team1Score ?? 0,
        team2Score: state.team2Score ?? 0,
        roundNumber: state.roundNumber ?? 1,
        bombState: state.bombState ?? 'none',
        bombSite: state.bombSite ?? '',
        bombTimer: state.bombTimer ?? 0,
        bombActionProgress: state.bombActionProgress ?? 0,
        players: playersMap,
        objectives,
      });
    });

    room.state.players.onAdd((player: any, key: string) => {
      const snap = toSnapshot(player, key);
      if (key === room.sessionId) {
        this.callbacks.onRespawn({ x: snap.x, y: snap.y, z: snap.z });
      }
      this.callbacks.onPlayerAdded(snap);
      player.onChange(() => {
        this.callbacks.onPlayerUpdated(toSnapshot(player, key));
      });
    });

    room.state.players.onRemove((_player: any, key: string) => {
      this.callbacks.onPlayerRemoved(key);
    });

    room.onMessage('hit_confirm', (msg: HitConfirmMessage) => {
      this.callbacks.onHitConfirm(msg);
    });

    room.onMessage('damaged', (msg: DamagedMessage) => {
      this.callbacks.onDamaged(msg);
    });

    room.onMessage('killfeed', (msg: KillfeedMessage) => {
      this.callbacks.onKillfeed(msg);
    });

    room.onMessage('round_over', (msg: RoundOverMessage) => {
      this.callbacks.onRoundOver(msg);
    });

    room.onMessage('match_over', (msg: MatchOverMessage) => {
      this.callbacks.onMatchOver(msg);
    });

    room.onMessage('respawn', (pos: Vec3) => {
      this.callbacks.onRespawn(pos);
    });

    room.onMessage('pong', (msg: { t: number }) => {
      this.pingMs = Math.max(1, Math.round(performance.now() - msg.t));
    });

    room.onLeave((code) => {
      if (this.pingTimer) {
        window.clearInterval(this.pingTimer);
        this.pingTimer = undefined;
      }
      if (this.room === room) {
        this.room = null;
        this.callbacks.onDisconnected(code === 1000 ? 'Left match' : `Disconnected (${code})`);
      }
    });

    this.pingTimer = window.setInterval(() => {
      room.send('ping', { t: performance.now(), rtt: this.pingMs });
    }, 2000);
  }
}
