import vehicles from '../src/data/vehicles.json';
import riders from '../src/data/riders.json';
import casual from '../assets/casual.json';
import racer from '../assets/racer.json';
import { bodyPlan, type RigData } from '../src/sim/bodyplan';
import { Game } from '../src/sim/game';
import type { LevelSpec, Piece } from '../src/sim/level';
import type { Controls, RiderSpec, VehicleSpec } from '../src/sim/types';
import { clamp, wrap } from '../src/sim/units';

export const RIDERS = riders as unknown as Record<'casual' | 'racer', RiderSpec>;
export const VEHICLES = vehicles as unknown as Record<'bicycle' | 'motorbike', VehicleSpec>;
export const PLANS = { casual: bodyPlan(casual as RigData), racer: bodyPlan(racer as RigData) };
export const course = (...pieces: Piece[]): LevelSpec => ({ name: 'test', blurb: '', sky: ['', ''], hills: ['', ''], ground: ['', ''], pieces });
export const play = (level: LevelSpec, rider: keyof typeof RIDERS, vehicle: keyof typeof VEHICLES) => new Game(level, RIDERS[rider], VEHICLES[vehicle], PLANS[rider]);

/** A steady, unimaginative rider: holds a speed and keeps the wheels in line with the ground ahead. */
export function pilot(g: Game, target: number): Controls {
  const { x } = g.vehicle.chassis.getPosition(), v = g.vehicle.chassis.getLinearVelocity(), ahead = Math.max(0.6, v.x * 0.35);
  const h = (q: number) => g.level.heightAt(q), slope = Math.atan2(h(x + ahead + 0.5) - h(x + ahead - 0.5), 1);
  const air = !g.vehicle.wheels.some((w) => g.vehicle.onGround(w)), tilt = wrap(g.vehicle.chassis.getAngle() - clamp(slope, -0.6, 0.6)), spin = g.vehicle.chassis.getAngularVelocity();
  const lean = clamp(tilt * 2.5 + spin * 0.6, -1, 1), looping = tilt > 0.45;
  return { throttle: !air && !looping && v.x < target ? 1 : 0, brake: v.x > target + 2 && !air ? 0.5 : 0, lean: Math.abs(lean) > 0.15 ? lean : 0, eject: false };
}
