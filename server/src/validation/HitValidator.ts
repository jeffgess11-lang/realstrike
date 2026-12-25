import {
  ARENA_BOXES,
  type ArenaBox,
  type SharedWeaponConfig,
  type Vec3,
} from '@realstrike/shared';
import type { PlayerSchema } from '../rooms/ArenaState.js';

export interface RayHitPlayerResult {
  victimId: string;
  distance: number;
  isHeadshot: boolean;
  damage: number;
}

function intersectRayAABB(
  origin: Vec3,
  dir: Vec3,
  minX: number,
  minY: number,
  minZ: number,
  maxX: number,
  maxY: number,
  maxZ: number,
  maxDist: number
): number | null {
  let tmin = 0;
  let tmax = maxDist;

  const axes: Array<[number, number, number, number]> = [
    [origin.x, dir.x, minX, maxX],
    [origin.y, dir.y, minY, maxY],
    [origin.z, dir.z, minZ, maxZ],
  ];

  for (const [o, d, minB, maxB] of axes) {
    if (Math.abs(d) < 1e-8) {
      if (o < minB || o > maxB) return null;
    } else {
      let t1 = (minB - o) / d;
      let t2 = (maxB - o) / d;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
      }
      tmin = Math.max(tmin, t1);
      tmax = Math.min(tmax, t2);
      if (tmin > tmax) return null;
    }
  }

  return tmin;
}

function intersectBox(origin: Vec3, dir: Vec3, box: ArenaBox, maxDist: number): number | null {
  return intersectRayAABB(
    origin,
    dir,
    box.x - box.w / 2,
    box.y - box.h / 2,
    box.z - box.d / 2,
    box.x + box.w / 2,
    box.y + box.h / 2,
    box.z + box.d / 2,
    maxDist
  );
}

function computeFalloffDamage(
  weapon: SharedWeaponConfig,
  distance: number,
  isHeadshot: boolean
): number {
  const falloffStart = weapon.range * 0.35;
  let ratio = 1.0;
  if (distance > falloffStart && weapon.range > falloffStart) {
    const t = Math.min(1, (distance - falloffStart) / (weapon.range - falloffStart));
    ratio = 1 - t * (1 - weapon.minDamageRatio);
  }
  const base = weapon.damage * ratio;
  return Math.max(1, Math.round(isHeadshot ? base * weapon.headshotMultiplier : base));
}

export function validateHitscan(
  shooterId: string,
  origin: Vec3,
  rawDir: Vec3,
  weapon: SharedWeaponConfig,
  players: Map<string, PlayerSchema> | Iterable<[string, PlayerSchema]>,
  worldBoxes: ArenaBox[] = ARENA_BOXES
): RayHitPlayerResult | null {
  const len = Math.hypot(rawDir.x, rawDir.y, rawDir.z);
  if (len < 1e-5) return null;
  const dir: Vec3 = { x: rawDir.x / len, y: rawDir.y / len, z: rawDir.z / len };

  let closestWorldDist = weapon.range;

  for (const box of worldBoxes) {
    const t = intersectBox(origin, dir, box, closestWorldDist);
    if (t !== null && t < closestWorldDist) {
      closestWorldDist = t;
    }
  }

  let bestHit: RayHitPlayerResult | null = null;
  let bestDist = closestWorldDist;

  for (const [id, target] of players) {
    if (id === shooterId || !target.alive) continue;

    const halfWidth = 0.42;
    const headMinY = target.crouching ? target.y - 0.05 : target.y + 0.42;
    const headMaxY = target.crouching ? target.y + 0.4 : target.y + 0.92;
    const bodyMinY = target.y - 0.92;
    const bodyMaxY = headMinY;

    const headHitDist = intersectRayAABB(
      origin,
      dir,
      target.x - 0.24,
      headMinY,
      target.z - 0.24,
      target.x + 0.24,
      headMaxY,
      target.z + 0.24,
      bestDist
    );

    if (headHitDist !== null && headHitDist < bestDist) {
      bestDist = headHitDist;
      bestHit = {
        victimId: id,
        distance: headHitDist,
        isHeadshot: true,
        damage: computeFalloffDamage(weapon, headHitDist, true),
      };
      continue;
    }

    const bodyHitDist = intersectRayAABB(
      origin,
      dir,
      target.x - halfWidth,
      bodyMinY,
      target.z - halfWidth,
      target.x + halfWidth,
      bodyMaxY,
      target.z + halfWidth,
      bestDist
    );

    if (bodyHitDist !== null && bodyHitDist < bestDist) {
      bestDist = bodyHitDist;
      bestHit = {
        victimId: id,
        distance: bodyHitDist,
        isHeadshot: false,
        damage: computeFalloffDamage(weapon, bodyHitDist, false),
      };
    }
  }

  return bestHit;
}
