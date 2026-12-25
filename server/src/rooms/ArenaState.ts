import { Schema, MapSchema, ArraySchema, defineTypes } from '@colyseus/schema';
import {
  FFA_SCORE_LIMIT,
  MATCH_DURATION_SECONDS,
  PLAYER_MAX_HP,
} from '@realstrike/shared';

export class PlayerSchema extends Schema {
  id = '';
  name = 'Soldier';
  x = 0;
  y = 2;
  z = 0;
  yaw = 0;
  pitch = 0;
  hp = PLAYER_MAX_HP;
  alive = true;
  crouching = false;
  weaponId = 'm4a1';
  kills = 0;
  deaths = 0;
  assists = 0;
  score = 0;
  pingMs = 0;
  team = 0; // 0 = FFA, 1 = Alpha (Blue / Attackers), 2 = Bravo (Red / Defenders)
}

defineTypes(PlayerSchema, {
  id: 'string',
  name: 'string',
  x: 'number',
  y: 'number',
  z: 'number',
  yaw: 'number',
  pitch: 'number',
  hp: 'uint16',
  alive: 'boolean',
  crouching: 'boolean',
  weaponId: 'string',
  kills: 'uint16',
  deaths: 'uint16',
  assists: 'uint16',
  score: 'int32',
  pingMs: 'uint16',
  team: 'uint8',
});

export class ObjectiveSchema extends Schema {
  id = 'A';
  label = 'Point A';
  x = 0;
  y = 0;
  z = 0;
  radius = 5;
  ownerTeam = 0; // 0 = Neutral, 1 = Alpha, 2 = Bravo
  progress = 0; // -100 (Bravo) .. 0 (Neutral) .. +100 (Alpha)
  contested = false;
}

defineTypes(ObjectiveSchema, {
  id: 'string',
  label: 'string',
  x: 'number',
  y: 'number',
  z: 'number',
  radius: 'number',
  ownerTeam: 'uint8',
  progress: 'number',
  contested: 'boolean',
});

export class ArenaRoomState extends Schema {
  phase = 'playing';
  timeRemaining = MATCH_DURATION_SECONDS;
  scoreLimit = FFA_SCORE_LIMIT;
  mode = 'ffa';
  mapId = 'arena';
  roomCode = '';
  isPrivate = false;
  team1Score = 0;
  team2Score = 0;
  roundNumber = 1;
  bombState = 'none'; // none | planted | defused | detonated
  bombSite = '';
  bombTimer = 0;
  bombActionProgress = 0;
  players = new MapSchema<PlayerSchema>();
  objectives = new ArraySchema<ObjectiveSchema>();
}

defineTypes(ArenaRoomState, {
  phase: 'string',
  timeRemaining: 'number',
  scoreLimit: 'uint16',
  mode: 'string',
  mapId: 'string',
  roomCode: 'string',
  isPrivate: 'boolean',
  team1Score: 'uint16',
  team2Score: 'uint16',
  roundNumber: 'uint8',
  bombState: 'string',
  bombSite: 'string',
  bombTimer: 'number',
  bombActionProgress: 'number',
  players: { map: PlayerSchema },
  objectives: [ObjectiveSchema],
});
