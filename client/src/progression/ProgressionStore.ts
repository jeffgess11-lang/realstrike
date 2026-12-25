import type { WeaponId } from '@realstrike/shared';

export interface ChallengeProgress {
  id: string;
  title: string;
  target: number;
  current: number;
  xpReward: number;
  completed: boolean;
}

export interface OperatorStyle {
  id: string;
  name: string;
  bodyHex: number;
  accentCss: string;
}

export const OPERATOR_STYLES: OperatorStyle[] = [
  { id: 'ranger', name: 'Urban Ranger', bodyHex: 0x3b82f6, accentCss: '#3b82f6' },
  { id: 'ghost', name: 'Shadow Recon', bodyHex: 0x334155, accentCss: '#64748b' },
  { id: 'vanguard', name: 'Crimson Vanguard', bodyHex: 0xef4444, accentCss: '#ef4444' },
  { id: 'woodland', name: 'Pinewood Tactician', bodyHex: 0x15803d, accentCss: '#22c55e' },
  { id: 'desert', name: 'Sandstorm Breacher', bodyHex: 0xb45309, accentCss: '#f59e0b' },
];

export interface PlayerProfile {
  callsign: string;
  operatorStyleId: string;
  xp: number;
  level: number;
  kills: number;
  headshots: number;
  deaths: number;
  matchesPlayed: number;
  bestZombieWave: number;
  weaponKills: Partial<Record<WeaponId, number>>;
  challenges: ChallengeProgress[];
}

const PROFILE_KEY = 'realstrike_profile_v1';

export function xpForLevel(level: number): number {
  return 250 + (level - 1) * 180;
}

export function getRankTitle(level: number): string {
  if (level >= 15) return 'Legend';
  if (level >= 10) return 'Commander';
  if (level >= 6) return 'Veteran';
  if (level >= 4) return 'Specialist';
  if (level >= 2) return 'Operator';
  return 'Recruit';
}

function defaultChallenges(): ChallengeProgress[] {
  return [
    { id: 'elim_10', title: 'Score 10 Eliminations', target: 10, current: 0, xpReward: 200, completed: false },
    { id: 'hs_3', title: 'Land 3 Headshots', target: 3, current: 0, xpReward: 250, completed: false },
    { id: 'zomb_wave2', title: 'Reach Wave 2 in Zombies', target: 2, current: 0, xpReward: 300, completed: false },
    { id: 'elim_25', title: 'Score 25 Total Eliminations', target: 25, current: 0, xpReward: 400, completed: false },
  ];
}

export class ProgressionStore {
  public profile: PlayerProfile;

  constructor() {
    this.profile = this.load();
  }

  private load(): PlayerProfile {
    const savedCallsign = localStorage.getItem('realstrike_player_name_v1') || 'Operator';
    const base: PlayerProfile = {
      callsign: savedCallsign,
      operatorStyleId: 'ranger',
      xp: 0,
      level: 1,
      kills: 0,
      headshots: 0,
      deaths: 0,
      matchesPlayed: 0,
      bestZombieWave: 0,
      weaponKills: {},
      challenges: defaultChallenges(),
    };

    try {
      const raw = localStorage.getItem(PROFILE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw) as Partial<PlayerProfile>;
      return {
        ...base,
        ...parsed,
        weaponKills: { ...base.weaponKills, ...(parsed.weaponKills ?? {}) },
        challenges:
          Array.isArray(parsed.challenges) && parsed.challenges.length > 0
            ? parsed.challenges
            : base.challenges,
      };
    } catch {
      return base;
    }
  }

  public save(): void {
    try {
      localStorage.setItem(PROFILE_KEY, JSON.stringify(this.profile));
      localStorage.setItem('realstrike_player_name_v1', this.profile.callsign);
    } catch {
      // Ignore private browsing storage errors
    }
  }

  public setCallsign(name: string): void {
    this.profile.callsign = name.trim().slice(0, 16) || 'Operator';
    this.save();
  }

  public setOperatorStyle(styleId: string): void {
    if (OPERATOR_STYLES.some((s) => s.id === styleId)) {
      this.profile.operatorStyleId = styleId;
      this.save();
    }
  }

  public addXp(amount: number): { leveledUp: boolean; newLevel: number } {
    this.profile.xp += Math.max(0, Math.round(amount));
    let leveledUp = false;
    while (this.profile.xp >= xpForLevel(this.profile.level)) {
      this.profile.xp -= xpForLevel(this.profile.level);
      this.profile.level++;
      leveledUp = true;
    }
    this.save();
    return { leveledUp, newLevel: this.profile.level };
  }

  public recordElimination(weaponId: WeaponId, isHeadshot: boolean): void {
    this.profile.kills++;
    if (isHeadshot) this.profile.headshots++;
    this.profile.weaponKills[weaponId] = (this.profile.weaponKills[weaponId] ?? 0) + 1;

    this.addXp(isHeadshot ? 65 : 50);
    this.bumpChallenge('elim_10', 1);
    this.bumpChallenge('elim_25', 1);
    if (isHeadshot) this.bumpChallenge('hs_3', 1);
    this.save();
  }

  public recordDeath(): void {
    this.profile.deaths++;
    this.save();
  }

  public recordMatchPlayed(): void {
    this.profile.matchesPlayed++;
    this.addXp(40);
    this.save();
  }

  public recordZombieWave(wave: number): void {
    if (wave > this.profile.bestZombieWave) {
      this.profile.bestZombieWave = wave;
    }
    const ch = this.profile.challenges.find((c) => c.id === 'zomb_wave2');
    if (ch && !ch.completed) {
      ch.current = Math.max(ch.current, wave);
      if (ch.current >= ch.target) {
        ch.completed = true;
        this.addXp(ch.xpReward);
      }
    }
    this.addXp(75);
    this.save();
  }

  private bumpChallenge(id: string, delta: number): void {
    const ch = this.profile.challenges.find((c) => c.id === id);
    if (!ch || ch.completed) return;
    ch.current = Math.min(ch.target, ch.current + delta);
    if (ch.current >= ch.target) {
      ch.completed = true;
      this.addXp(ch.xpReward);
    }
  }
}
