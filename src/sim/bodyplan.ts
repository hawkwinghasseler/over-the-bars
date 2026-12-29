import { DEG, type P, rot } from './units';

interface RigBone { name: string; parent?: string; x?: number; y?: number; rotation?: number; length?: number }
export interface RigData { bones: RigBone[] }
export interface BodyPlan { thigh: number; shin: number; uarm: number; farm: number; /** Shoulder and neck from the hip, along the torso. */ shoulder: P; neck: P; /** Base of the skull from the bottom of the neck, along the neck, and the size of the head next to an adult's. */ skull: P; headSize: number; /** Angle between shin and foot as drawn. */ footRest: number; /** Size next to an adult. */ size: number }

const ADULT_SHIN = 365.04, ADULT_NECK = 48;
/** Reads a rider's proportions from the rig, so the physics always matches the drawing. */
export function bodyPlan(rig: RigData): BodyPlan {
  const world = new Map<string, { o: P; a: number; length: number }>();
  for (const b of rig.bones) {
    const p = world.get(b.parent ?? '') ?? { o: [0, 0] as P, a: 0 }, v = rot([b.x ?? 0, b.y ?? 0], p.a);
    world.set(b.name, { o: [p.o[0] + v[0], p.o[1] + v[1]], a: p.a + (b.rotation ?? 0) * DEG, length: b.length ?? 0 });
  }
  const get = (n: string) => { const w = world.get(n); if (!w) throw new Error(`The rider rig has no bone called ${n}`); return w; };
  const local = (n: string, from = get('torso')) => rot([get(n).o[0] - from.o[0], get(n).o[1] - from.o[1]], -from.a), skull = local('head', get('neck'));
  return {
    size: get('shin_n').length / ADULT_SHIN, thigh: get('thigh_n').length, shin: get('shin_n').length, uarm: get('uarm_n').length, farm: get('farm_n').length,
    shoulder: local('uarm_n'), neck: local('neck'), skull, headSize: skull[0] / ADULT_NECK, footRest: get('foot_n').a - get('shin_n').a,
  };
}

/**
 * Joint angles for a two-part limb reaching from `from` to `to`. `bend` picks the side the middle joint goes to.
 * `reach` is how stretched the limb is: above 1 it cannot get there.
 */
export function reachFor(from: P, to: P, l1: number, l2: number, bend: 1 | -1) {
  const dx = to[0] - from[0], dy = to[1] - from[1], raw = Math.hypot(dx, dy), d = Math.min(raw, l1 + l2 - 0.01);
  const upper = Math.atan2(dy, dx) + bend * Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const mid: P = [from[0] + l1 * Math.cos(upper), from[1] + l1 * Math.sin(upper)];
  return { upper, lower: Math.atan2(to[1] - mid[1], to[0] - mid[0]), mid, reach: raw / (l1 + l2) };
}
