export const GAME_NAME = 'REALSTRIKE';
export const DEFAULT_SERVER_PORT = 2567;

export type GraphicsPreset = 'LOW' | 'MEDIUM' | 'HIGH';
export type GameMode = 'ffa' | 'tdm' | 'domination' | 'snd';
export type MatchPhase = 'playing' | 'round_over' | 'ended';
export type MapId = 'arena' | 'monroe_108_w_elm';

export interface GameModeDefinition {
  id: GameMode;
  name: string;
  shortName: string;
  teamBased: boolean;
  scoreLimit: number;
  durationSeconds: number;
  description: string;
}

export const GAME_MODES: Record<GameMode, GameModeDefinition> = {
  ffa: {
    id: 'ffa',
    name: 'Free-for-All',
    shortName: 'FFA',
    teamBased: false,
    scoreLimit: 15,
    durationSeconds: 300,
    description: 'Every operator for themselves. First to 15 eliminations wins.',
  },
  tdm: {
    id: 'tdm',
    name: 'Team Deathmatch',
    shortName: 'TDM',
    teamBased: true,
    scoreLimit: 30,
    durationSeconds: 360,
    description: 'Alpha vs Bravo. First team to 30 eliminations wins.',
  },
  domination: {
    id: 'domination',
    name: 'Domination',
    shortName: 'DOM',
    teamBased: true,
    scoreLimit: 150,
    durationSeconds: 420,
    description: 'Capture and hold points A, B, and C. First team to 150 points wins.',
  },
  snd: {
    id: 'snd',
    name: 'Search & Destroy',
    shortName: 'S&D',
    teamBased: true,
    scoreLimit: 4,
    durationSeconds: 90,
    description: 'No mid-round respawns. Attackers plant at A or B; Defenders defuse. First to 4 rounds wins.',
  },
};

export interface MapObjectivePoint {
  id: 'A' | 'B' | 'C';
  label: string;
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface MapDefinition {
  id: MapId;
  name: string;
  description: string;
  glbMobileUrl?: string;
  glbHighUrl?: string;
  collisionUrl?: string;
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  spawns: Vec3[];
  team1Spawns: Vec3[];
  team2Spawns: Vec3[];
  dominationPoints: MapObjectivePoint[];
  bombSites: MapObjectivePoint[];
}

export type WeaponCategory =
  | 'assault_rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'pistol'
  | 'lmg';

export type WeaponId = 'm4a1' | 'mp5' | 'm870' | 'ax50' | 'p226' | 'm249';

export type AttachmentSlot = 'optic' | 'muzzle' | 'grip' | 'magazine' | 'stock';

export interface AttachmentConfig {
  id: string;
  name: string;
  slot: AttachmentSlot;
  description: string;
  damageMult?: number;
  rangeMult?: number;
  fireRateMult?: number;
  magBonusPct?: number;
  reloadTimeMult?: number;
  recoilMult?: number;
  spreadMult?: number;
  adsSpeedMult?: number;
  adsFov?: number;
  moveSpeedMult?: number;
}

export type EquippedAttachments = Partial<Record<AttachmentSlot, string>>;

export interface SharedWeaponConfig {
  id: WeaponId;
  category: WeaponCategory;
  isSecondary?: boolean;
  name: string;
  damage: number;
  pellets: number;
  fireRateRpm: number;
  magSize: number;
  reserveMax: number;
  reloadTime: number;
  range: number;
  minDamageRatio: number;
  recoilPitch: number;
  recoilYaw: number;
  hipSpread: number;
  adsSpread: number;
  adsSpeed: number;
  adsFov: number;
  moveSpeedMult: number;
  headshotMultiplier: number;
  color: number;
}

export const MAX_PLAYERS_PER_ROOM = 8;
export const FFA_SCORE_LIMIT = 15;
export const MATCH_DURATION_SECONDS = 300;
export const RESPAWN_DELAY_MS = 3000;
export const PLAYER_MAX_HP = 100;
export const PLAYER_RADIUS = 0.35;
export const PLAYER_HEIGHT = 1.8;

export const SHARED_WEAPONS: Record<WeaponId, SharedWeaponConfig> = {
  m4a1: {
    id: 'm4a1',
    category: 'assault_rifle',
    name: 'M4A1 Tactical',
    damage: 28,
    pellets: 1,
    fireRateRpm: 680,
    magSize: 30,
    reserveMax: 120,
    reloadTime: 1.65,
    range: 110,
    minDamageRatio: 0.65,
    recoilPitch: 0.022,
    recoilYaw: 0.008,
    hipSpread: 0.024,
    adsSpread: 0.003,
    adsSpeed: 13,
    adsFov: 56,
    moveSpeedMult: 1.0,
    headshotMultiplier: 1.5,
    color: 0x2b303a,
  },
  mp5: {
    id: 'mp5',
    category: 'smg',
    name: 'MP5-K Viper',
    damage: 21,
    pellets: 1,
    fireRateRpm: 880,
    magSize: 32,
    reserveMax: 160,
    reloadTime: 1.35,
    range: 65,
    minDamageRatio: 0.45,
    recoilPitch: 0.016,
    recoilYaw: 0.01,
    hipSpread: 0.02,
    adsSpread: 0.006,
    adsSpeed: 17,
    adsFov: 60,
    moveSpeedMult: 1.07,
    headshotMultiplier: 1.4,
    color: 0x1f2937,
  },
  m870: {
    id: 'm870',
    category: 'shotgun',
    name: 'M870 Breacher',
    damage: 16,
    pellets: 8,
    fireRateRpm: 82,
    magSize: 6,
    reserveMax: 36,
    reloadTime: 2.1,
    range: 32,
    minDamageRatio: 0.25,
    recoilPitch: 0.068,
    recoilYaw: 0.018,
    hipSpread: 0.065,
    adsSpread: 0.042,
    adsSpeed: 12,
    adsFov: 60,
    moveSpeedMult: 1.01,
    headshotMultiplier: 1.3,
    color: 0x374151,
  },
  ax50: {
    id: 'ax50',
    category: 'sniper',
    name: 'AX-50 Marksman',
    damage: 86,
    pellets: 1,
    fireRateRpm: 48,
    magSize: 5,
    reserveMax: 25,
    reloadTime: 2.4,
    range: 180,
    minDamageRatio: 0.9,
    recoilPitch: 0.085,
    recoilYaw: 0.012,
    hipSpread: 0.07,
    adsSpread: 0.0005,
    adsSpeed: 8.5,
    adsFov: 30,
    moveSpeedMult: 0.91,
    headshotMultiplier: 1.8,
    color: 0x365314,
  },
  p226: {
    id: 'p226',
    category: 'pistol',
    isSecondary: true,
    name: 'P226 Sidearm',
    damage: 32,
    pellets: 1,
    fireRateRpm: 420,
    magSize: 15,
    reserveMax: 60,
    reloadTime: 1.15,
    range: 70,
    minDamageRatio: 0.5,
    recoilPitch: 0.018,
    recoilYaw: 0.005,
    hipSpread: 0.016,
    adsSpread: 0.004,
    adsSpeed: 19,
    adsFov: 62,
    moveSpeedMult: 1.08,
    headshotMultiplier: 1.5,
    color: 0x475569,
  },
  m249: {
    id: 'm249',
    category: 'lmg',
    name: 'M249 SAW',
    damage: 25,
    pellets: 1,
    fireRateRpm: 620,
    magSize: 80,
    reserveMax: 240,
    reloadTime: 3.1,
    range: 115,
    minDamageRatio: 0.7,
    recoilPitch: 0.025,
    recoilYaw: 0.013,
    hipSpread: 0.036,
    adsSpread: 0.005,
    adsSpeed: 8.0,
    adsFov: 54,
    moveSpeedMult: 0.86,
    headshotMultiplier: 1.45,
    color: 0x3f3f46,
  },
};

export const ATTACHMENTS: Record<string, AttachmentConfig> = {
  // Optics
  optic_irons: {
    id: 'optic_irons',
    name: 'Iron Sights',
    slot: 'optic',
    description: 'Standard iron sights. Fastest ADS handling.',
    adsSpeedMult: 1.08,
  },
  optic_red_dot: {
    id: 'optic_red_dot',
    name: 'Reflex Red Dot',
    slot: 'optic',
    description: 'Crisp sight picture and slightly tighter ADS spread.',
    spreadMult: 0.9,
    adsFov: 54,
  },
  optic_acog: {
    id: 'optic_acog',
    name: '3x Tactical Optic',
    slot: 'optic',
    description: 'Higher zoom for mid-long range; slower ADS.',
    adsFov: 40,
    adsSpeedMult: 0.85,
    spreadMult: 0.82,
  },

  // Muzzles
  muzzle_std: {
    id: 'muzzle_std',
    name: 'Standard Flash Hider',
    slot: 'muzzle',
    description: 'Balanced baseline barrel attachment.',
  },
  muzzle_compensator: {
    id: 'muzzle_compensator',
    name: 'Pro Compensator',
    slot: 'muzzle',
    description: '-20% recoil kick for sustained accuracy.',
    recoilMult: 0.8,
  },
  muzzle_suppressor: {
    id: 'muzzle_suppressor',
    name: 'Tactical Suppressor',
    slot: 'muzzle',
    description: '-15% spread and quieter profile; -10% range.',
    spreadMult: 0.85,
    rangeMult: 0.9,
    recoilMult: 0.92,
  },
  muzzle_heavy_barrel: {
    id: 'muzzle_heavy_barrel',
    name: 'Heavy Rifled Barrel',
    slot: 'muzzle',
    description: '+20% effective range and +6% damage; slower ADS.',
    rangeMult: 1.2,
    damageMult: 1.06,
    adsSpeedMult: 0.9,
  },

  // Grips
  grip_none: {
    id: 'grip_none',
    name: 'No Underbarrel',
    slot: 'grip',
    description: 'Standard handguard.',
  },
  grip_vertical: {
    id: 'grip_vertical',
    name: 'Vertical Foregrip',
    slot: 'grip',
    description: '-18% recoil; minor ADS speed trade-off.',
    recoilMult: 0.82,
    adsSpeedMult: 0.94,
  },
  grip_angled: {
    id: 'grip_angled',
    name: 'Angled Grip',
    slot: 'grip',
    description: '+18% faster ADS speed.',
    adsSpeedMult: 1.18,
  },

  // Magazines
  mag_standard: {
    id: 'mag_standard',
    name: 'Standard Magazine',
    slot: 'magazine',
    description: 'Factory capacity and reload speed.',
  },
  mag_extended: {
    id: 'mag_extended',
    name: 'Extended Magazine',
    slot: 'magazine',
    description: '+35% magazine & reserve capacity; +15% reload time.',
    magBonusPct: 0.35,
    reloadTimeMult: 1.15,
    moveSpeedMult: 0.97,
  },
  mag_fast: {
    id: 'mag_fast',
    name: 'Sleight-of-Hand Mag',
    slot: 'magazine',
    description: '-22% reload duration.',
    reloadTimeMult: 0.78,
  },

  // Stocks
  stock_standard: {
    id: 'stock_standard',
    name: 'Standard Stock',
    slot: 'stock',
    description: 'Balanced stability.',
  },
  stock_light: {
    id: 'stock_light',
    name: 'Skeleton Stock',
    slot: 'stock',
    description: '+5% move speed and +12% ADS speed; +10% recoil.',
    moveSpeedMult: 1.05,
    adsSpeedMult: 1.12,
    recoilMult: 1.1,
  },
  stock_heavy: {
    id: 'stock_heavy',
    name: 'Marksman Stock',
    slot: 'stock',
    description: '-15% recoil and -12% spread; -4% move speed.',
    recoilMult: 0.85,
    spreadMult: 0.88,
    moveSpeedMult: 0.96,
  },
};

export function computeWeaponStats(
  weaponId: WeaponId,
  attachments: EquippedAttachments = {}
): SharedWeaponConfig {
  const base = SHARED_WEAPONS[weaponId];
  const result: SharedWeaponConfig = { ...base };

  let damageMult = 1;
  let rangeMult = 1;
  let fireRateMult = 1;
  let magBonusPct = 0;
  let reloadMult = 1;
  let recoilMult = 1;
  let spreadMult = 1;
  let adsSpeedMult = 1;
  let moveSpeedMult = 1;

  for (const slot of ['optic', 'muzzle', 'grip', 'magazine', 'stock'] as AttachmentSlot[]) {
    const attId = attachments[slot];
    if (!attId) continue;
    const att = ATTACHMENTS[attId];
    if (!att || att.slot !== slot) continue;

    if (att.damageMult) damageMult *= att.damageMult;
    if (att.rangeMult) rangeMult *= att.rangeMult;
    if (att.fireRateMult) fireRateMult *= att.fireRateMult;
    if (att.magBonusPct) magBonusPct += att.magBonusPct;
    if (att.reloadTimeMult) reloadMult *= att.reloadTimeMult;
    if (att.recoilMult) recoilMult *= att.recoilMult;
    if (att.spreadMult) spreadMult *= att.spreadMult;
    if (att.adsSpeedMult) adsSpeedMult *= att.adsSpeedMult;
    if (att.moveSpeedMult) moveSpeedMult *= att.moveSpeedMult;
    if (att.adsFov && base.category !== 'sniper') {
      result.adsFov = att.adsFov;
    }
  }

  result.damage = Math.round(base.damage * damageMult);
  result.range = Math.round(base.range * rangeMult);
  result.fireRateRpm = Math.round(base.fireRateRpm * fireRateMult);
  result.magSize = Math.max(1, Math.round(base.magSize * (1 + magBonusPct)));
  result.reserveMax = Math.max(result.magSize, Math.round(base.reserveMax * (1 + magBonusPct)));
  result.reloadTime = Number((base.reloadTime * reloadMult).toFixed(2));
  result.recoilPitch = base.recoilPitch * recoilMult;
  result.recoilYaw = base.recoilYaw * recoilMult;
  result.hipSpread = base.hipSpread * spreadMult;
  result.adsSpread = base.adsSpread * spreadMult;
  result.adsSpeed = base.adsSpeed * adsSpeedMult;
  result.moveSpeedMult = base.moveSpeedMult * moveSpeedMult;

  return result;
}

export interface LoadoutSelection {
  primaryId: WeaponId;
  secondaryId: WeaponId;
  attachments: Record<WeaponId, EquippedAttachments>;
}

export function getDefaultLoadout(): LoadoutSelection {
  return {
    primaryId: 'm4a1',
    secondaryId: 'p226',
    attachments: {
      m4a1: { optic: 'optic_red_dot', muzzle: 'muzzle_std', grip: 'grip_none', magazine: 'mag_standard', stock: 'stock_standard' },
      mp5: { optic: 'optic_red_dot', muzzle: 'muzzle_std', grip: 'grip_none', magazine: 'mag_standard', stock: 'stock_standard' },
      m870: { optic: 'optic_irons', muzzle: 'muzzle_std', grip: 'grip_none', magazine: 'mag_standard', stock: 'stock_standard' },
      ax50: { optic: 'optic_acog', muzzle: 'muzzle_std', grip: 'grip_none', magazine: 'mag_standard', stock: 'stock_standard' },
      p226: { optic: 'optic_irons', muzzle: 'muzzle_std', grip: 'grip_none', magazine: 'mag_standard', stock: 'stock_standard' },
      m249: { optic: 'optic_red_dot', muzzle: 'muzzle_std', grip: 'grip_none', magazine: 'mag_standard', stock: 'stock_standard' },
    },
  };
}

export interface ArenaBox {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  color: number;
}

export const ARENA_BOXES: ArenaBox[] = [
  { x: 0, y: -0.5, z: 0, w: 60, h: 1, d: 60, color: 0x1e2430 },
  { x: 0, y: 2.5, z: -30, w: 60, h: 5, d: 1, color: 0x2a3342 },
  { x: 0, y: 2.5, z: 30, w: 60, h: 5, d: 1, color: 0x2a3342 },
  { x: -30, y: 2.5, z: 0, w: 1, h: 5, d: 60, color: 0x2a3342 },
  { x: 30, y: 2.5, z: 0, w: 1, h: 5, d: 60, color: 0x2a3342 },
  { x: -6, y: 0.85, z: 4, w: 2.4, h: 1.7, d: 2.4, color: 0x3b4659 },
  { x: 6, y: 0.85, z: -4, w: 2.4, h: 1.7, d: 2.4, color: 0x3b4659 },
  { x: -12, y: 1.25, z: -10, w: 4.5, h: 2.5, d: 2.0, color: 0x334155 },
  { x: 12, y: 1.25, z: 10, w: 4.5, h: 2.5, d: 2.0, color: 0x334155 },
  { x: 0, y: 0.5, z: -10, w: 6, h: 1, d: 4, color: 0x334155 },
  { x: 0, y: 0.5, z: 10, w: 6, h: 1, d: 4, color: 0x334155 },
  { x: 0, y: 1.4, z: 0, w: 3.2, h: 2.8, d: 3.2, color: 0x475569 },
  { x: -16, y: 1.0, z: 8, w: 3, h: 2, d: 3, color: 0x3b4659 },
  { x: 16, y: 1.0, z: -8, w: 3, h: 2, d: 3, color: 0x3b4659 },
];

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export const ARENA_SPAWN_POINTS: Vec3[] = [
  { x: -20, y: 2.0, z: -20 },
  { x: 20, y: 2.0, z: 20 },
  { x: -20, y: 2.0, z: 20 },
  { x: 20, y: 2.0, z: -20 },
  { x: 0, y: 2.0, z: -22 },
  { x: 0, y: 2.0, z: 22 },
  { x: -22, y: 2.0, z: 0 },
  { x: 22, y: 2.0, z: 0 },
];

export const MONROE_SPAWN_POINTS: Vec3[] = [
  { x: 0, y: 2.0, z: 55 },
  { x: -45, y: 2.0, z: 55 },
  { x: 45, y: 2.0, z: 55 },
  { x: -30, y: 2.0, z: 95 },
  { x: 35, y: 2.0, z: 95 },
  { x: 70, y: 2.0, z: 15 },
  { x: -85, y: 2.0, z: 30 },
  { x: 5, y: 2.0, z: -85 },
];

export const MAPS: Record<MapId, MapDefinition> = {
  monroe_108_w_elm: {
    id: 'monroe_108_w_elm',
    name: "Monroe: 108 W Elm & St. Mary's Park",
    description: "Real-world Monroe, MI block — SMCC, St. Mary Church, St. Mary's Park & River Raisin",
    glbMobileUrl: '/maps/monroe_108_w_elm_mobile.glb',
    glbHighUrl: '/maps/monroe_108_w_elm_high.glb',
    collisionUrl: '/maps/monroe_108_w_elm_collision.json',
    bounds: { minX: -145, maxX: 145, minZ: -120, maxZ: 155 },
    spawns: MONROE_SPAWN_POINTS,
    team1Spawns: [
      { x: -85, y: 2.0, z: 30 },
      { x: -45, y: 2.0, z: 55 },
      { x: -30, y: 2.0, z: 95 },
      { x: 0, y: 2.0, z: 55 },
    ],
    team2Spawns: [
      { x: 70, y: 2.0, z: 15 },
      { x: 45, y: 2.0, z: 55 },
      { x: 35, y: 2.0, z: 95 },
      { x: 5, y: 2.0, z: -85 },
    ],
    dominationPoints: [
      { id: 'A', label: 'West Elm Ave', x: -35, y: 0.15, z: 52, radius: 6.5 },
      { id: 'B', label: "St. Mary's Park", x: 5, y: 0.15, z: 88, radius: 6.5 },
      { id: 'C', label: 'St. Mary Church Side', x: 55, y: 0.15, z: 48, radius: 6.5 },
    ],
    bombSites: [
      { id: 'A', label: 'Site A — School Frontage', x: -18, y: 0.15, z: 54, radius: 6.0 },
      { id: 'B', label: "Site B — St. Mary's Park", x: 24, y: 0.15, z: 90, radius: 6.0 },
    ],
  },
  arena: {
    id: 'arena',
    name: 'Tactical Target Arena',
    description: 'Compact symmetrical arena for close-quarters drills & fast FFA',
    bounds: { minX: -29, maxX: 29, minZ: -29, maxZ: 29 },
    spawns: ARENA_SPAWN_POINTS,
    team1Spawns: [
      { x: -20, y: 2.0, z: -20 },
      { x: -20, y: 2.0, z: 20 },
      { x: -22, y: 2.0, z: 0 },
      { x: 0, y: 2.0, z: -22 },
    ],
    team2Spawns: [
      { x: 20, y: 2.0, z: 20 },
      { x: 20, y: 2.0, z: -20 },
      { x: 22, y: 2.0, z: 0 },
      { x: 0, y: 2.0, z: 22 },
    ],
    dominationPoints: [
      { id: 'A', label: 'North Platform', x: 0, y: 1.05, z: -10, radius: 5.0 },
      { id: 'B', label: 'Center Courtyard', x: -10, y: 0.1, z: 0, radius: 5.0 },
      { id: 'C', label: 'South Platform', x: 0, y: 1.05, z: 10, radius: 5.0 },
    ],
    bombSites: [
      { id: 'A', label: 'Site A — North', x: 0, y: 1.05, z: -10, radius: 4.8 },
      { id: 'B', label: 'Site B — South', x: 0, y: 1.05, z: 10, radius: 4.8 },
    ],
  },
};

export interface MoveMessage {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  crouching: boolean;
  seq: number;
}

export interface FireRay {
  dirX: number;
  dirY: number;
  dirZ: number;
}

export interface FireMessage {
  originX: number;
  originY: number;
  originZ: number;
  dirX: number;
  dirY: number;
  dirZ: number;
  rays?: FireRay[];
  weaponId: WeaponId;
}

export interface EquipLoadoutMessage {
  primaryId: WeaponId;
  secondaryId: WeaponId;
  attachments: Partial<Record<WeaponId, EquippedAttachments>>;
}

export interface HitConfirmMessage {
  victimId: string;
  damage: number;
  isHeadshot: boolean;
  eliminated: boolean;
}

export interface DamagedMessage {
  attackerId: string;
  damage: number;
  hp: number;
}

export interface KillfeedMessage {
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  weaponId: WeaponId;
  isHeadshot: boolean;
}

export interface MatchOverMessage {
  winnerId: string;
  winnerName: string;
  winnerTeam?: number;
  reason: 'score_limit' | 'time_limit';
}

export interface RoundOverMessage {
  roundNumber: number;
  winnerTeam: number;
  reason: 'eliminated' | 'bomb_detonated' | 'bomb_defused' | 'time_expired';
}

export interface ObjectiveActionMessage {
  active: boolean;
}

export interface PublicRoomSummary {
  roomId: string;
  clients: number;
  maxClients: number;
  mode: GameMode;
  mapId: MapId;
  phase: MatchPhase;
}

export interface ServerHealthResponse {
  status: 'ok';
  game: string;
  uptime: number;
}
