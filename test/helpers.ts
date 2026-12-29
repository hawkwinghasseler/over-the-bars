import vehicles from '../src/data/vehicles.json';
import riders from '../src/data/riders.json';
import { type BodyPlan, bodyPlan, type RigData } from '../src/sim/bodyplan';
import { Game } from '../src/sim/game';
import type { LevelSpec, Piece } from '../src/sim/level';
import { type Controls, crewOf, REST, type RiderSpec, type VehicleSpec } from '../src/sim/types';
import { ART, clamp, DEG, wrap } from '../src/sim/units';

export const RIDERS = riders as Record<keyof typeof riders, RiderSpec>;
export const VEHICLES = vehicles as unknown as Record<keyof typeof vehicles, VehicleSpec>;
const rigs = import.meta.glob<RigData>('../assets/*.json', { eager: true, import: 'default' });
export const PLANS = Object.fromEntries(Object.entries(RIDERS).map(([id, r]) => [id, bodyPlan(rigs[`../assets/${r.art}.json`])])) as Record<keyof typeof RIDERS, BodyPlan>;
export const course = (...pieces: Piece[]): LevelSpec => ({ name: 'test', blurb: '', sky: ['', ''], hills: ['', ''], ground: ['', ''], pieces });
export const play = (level: LevelSpec, rider: keyof typeof RIDERS | '', vehicle: keyof typeof VEHICLES) => new Game(level, (crewOf(VEHICLES[vehicle], VEHICLES[vehicle].closed ? '' : rider) as (keyof typeof RIDERS)[]).map((id) => ({ spec: RIDERS[id], plan: PLANS[id] })), VEHICLES[vehicle]);

/** Aims a pogo stick so that it comes down where the next bounce needs it, and pushes off every time until it is going well. */
function bouncer(g: Game): Controls {
  const v = g.vehicle, w = v.wheels[0], o = w.body.getPosition(), l = v.load(), down = v.onGround(w), aim = v.spec.engine.pogo!.aim * DEG;
  const reach = l.vx * 0.07 + clamp((l.vx - 3.4) * 0.07, -0.3, 0.3), tilt = v.chassis.getAngle() + Math.atan2(l.x - o.x, l.y - o.y) + reach;
  return { ...REST, lean: clamp(-tilt / aim, -1, 1), stance: !down && l.vy < 0.5 ? -1 : 0 };
}
/** Keeps a unicycle under its rider, leaning into the speed it wants. */
function balancer(g: Game, target: number, slope: number): Controls {
  const l = g.vehicle.load(), o = g.vehicle.wheels[0].body.getPosition(), v = g.vehicle.wheels[0].body.getLinearVelocity(), h = l.y - o.y, angle = Math.atan2(l.x - o.x, h), rate = (l.vx - v.x) / h;
  const want = clamp((target - l.vx) * 0.05, -0.16, 0.16) + slope * 0.3, off = angle - want, push = clamp(off * 9 + rate * 2 + slope * 2, -1, 1);
  return { ...REST, throttle: Math.max(0, push), brake: Math.max(0, -push), lean: clamp(-off * 5 - rate * 0.8, -1, 1) };
}
/** A steady, unimaginative rider: holds a speed and keeps the wheels in line with the ground ahead. */
export function pilot(g: Game, target: number): Controls {
  if (g.vehicle.spec.engine.pogo) return bouncer(g);
  const { x } = g.vehicle.chassis.getPosition(), v = g.vehicle.chassis.getLinearVelocity(), ahead = Math.max(0.6, v.x * 0.35);
  // The surface a wheel would meet: the ground, or the planks of a bridge or seesaw over it.
  const h = (q: number) => g.level.props.reduce((top, p) => { const c = p.body.getPosition(), d = q - c.x; return (p.kind === 'plank' || p.kind === 'ramp') && Math.abs(d) < p.w / 2 ? Math.max(top, c.y + p.h / 2 + d * Math.tan(p.body.getAngle())) : top; }, g.level.heightAt(q));
  const slope = Math.atan2(h(x + ahead + 0.5) - h(x + ahead - 0.5), 1);
  const air = !g.vehicle.wheels.some((w) => g.vehicle.onGround(w)), tilt = wrap(g.vehicle.chassis.getAngle() - clamp(slope, -0.6, 0.6)), spin = g.vehicle.chassis.getAngularVelocity();
  const lean = clamp(tilt * 2.5 + spin * 0.6, -1, 1), looping = tilt > 0.45;
  if (g.vehicle.spec.engine.unicycle && !air) return balancer(g, Math.min(target, 7), slope);
  // Crouch as something hard comes close, spring just before it. Over a bar the rider goes alone; anything else needs the wheels up too.
  const { hop, engine } = g.vehicle.spec, nose = x + Math.max(...g.vehicle.wheels.map((w) => w.spec.at[0] + w.spec.radius)) / ART;
  const sharp = (q: number) => g.level.heightAt(q + 0.06) - g.level.heightAt(q) > 0.05 || Math.min(h(q) - h(q + 0.2), g.level.heightAt(q) - g.level.heightAt(q + 0.2)) > 1.5;
  const prop = (d: number, ...kinds: string[]) => g.level.props.some((p) => { const near = p.body.getPosition().x - p.w / 2; return kinds.includes(p.kind) && p.body.isActive() && near > nose - 0.1 && near < nose + d; });
  const near = (d: number) => { for (let q = 0; q < d; q += 0.05) if (sharp(nose + q)) return true; return prop(d, 'log', 'crate'); };
  let stance = 0, tip = Math.abs(lean) > 0.15 ? lean : 0;
  if (hop && v.x > 2 && g.vehicle.wheels[0].spec.radius < 200) {
    const bar = !!hop.free && prop(v.x * 0.75, 'bar'), hard = near(v.x * 0.6);
    if ((bar && !prop(v.x * 0.3, 'bar')) || (hard && !near(v.x * 0.25))) stance = -1;
    if (hop.ollie && !air && hard) tip = near(v.x * 0.33) ? -1 : -0.35;
  }
  // No jumping: lean back to lift the front wheel onto it.
  if (!hop && engine.power && g.vehicle.wheels[0].spec.radius < 135 && !air && near(v.x * 0.27)) tip = -1;
  if (engine.thrust) { // the jet lifts the front over things, then the back, and otherwise just pushes
    const nose = g.vehicle.chassis.getAngle() - slope; let throttle = 0, brake = v.x > target + 1 ? 1 : 0;
    if (!air) { if (near(Math.max(1.1, v.x * 0.3))) { brake = 0.3; tip = nose < 0.22 ? -1 : 0; } else if (nose > 0.1 && (g.level.props.some((p) => p.kind === 'log' && Math.abs(p.body.getPosition().x - x) < 0.6) || g.level.heightAt(x + 0.4) - g.level.heightAt(x - 0.6) > 0.08)) { throttle = 0.6; brake = 0; tip = 1; } }
    return { ...REST, throttle, brake, lean: tip || 0.001 };
  }
  const go = !air && !looping && v.x < target && !(engine.kick && g.vehicle.stroke >= 0.5);
  return { ...REST, stance, throttle: go ? 1 : 0, brake: v.x > target + 2 && !air ? 0.5 : 0, lean: tip };
}
