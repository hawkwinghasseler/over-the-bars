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

/** Tips a pogo stick so that it comes down where the next bounce needs it, stops the turning again, and pushes off every time. */
function bouncer(g: Game): Controls {
  const v = g.vehicle, w = v.wheels[0], o = w.body.getPosition(), l = v.load();
  const off = Math.atan2(l.x - o.x, l.y - o.y) + (l.vx - 1.5) * 0.05 + l.vx * 0.07;
  return { ...REST, lean: clamp(-off * 2 + v.chassis.getAngularVelocity() * 0.4, -1, 1), stance: !v.onGround(w) && l.vy < 0.5 ? -1 : 0 };
}
/** Keeps a unicycle under its rider, leaning into the speed it wants. */
function balancer(g: Game, target: number, slope: number): Controls {
  const l = g.vehicle.load(), o = g.vehicle.wheels[0].body.getPosition(), v = g.vehicle.wheels[0].body.getLinearVelocity(), h = l.y - o.y;
  const want = clamp((target - l.vx) * 0.05, -0.14, 0.14) + slope * 0.3, off = Math.atan2(l.x - o.x, h) + ((l.vx - v.x) / h) * 0.2 - want, push = clamp(off * 7 + slope * 2, -1, 1);
  return { ...REST, throttle: Math.max(0, push), brake: Math.max(0, -push), lean: clamp(-off * 5, -1, 1) };
}
/** A steady, unimaginative rider: holds a speed and keeps the wheels in line with the ground ahead. */
export function pilot(g: Game, target: number): Controls {
  if (g.vehicle.spec.engine.pogo) return bouncer(g);
  const { x } = g.vehicle.chassis.getPosition(), v = g.vehicle.chassis.getLinearVelocity(), ahead = Math.max(0.6, v.x * 0.35);
  // The surface a wheel would meet: the ground, or the planks of a bridge or seesaw over it.
  const reach = g.vehicle.wheels[0].body.getPosition().y + 0.4, bed = (q: number) => g.level.under(q, reach);
  const h = (q: number) => g.level.props.reduce((top, p) => { const c = p.body.getPosition(), d = q - c.x; return ['plank', 'ramp', 'rotten', 'ferry'].includes(p.kind) && Math.abs(d) < p.w / 2 ? Math.max(top, c.y + p.h / 2 + d * Math.tan(p.body.getAngle())) : top; }, bed(q));
  const slope = Math.atan2(h(x + ahead + 0.5) - h(x + ahead - 0.5), 1);
  const air = !g.vehicle.wheels.some((w) => g.vehicle.onGround(w)), tilt = wrap(g.vehicle.chassis.getAngle() - clamp(slope, -0.6, 0.6)), spin = g.vehicle.chassis.getAngularVelocity();
  // A ferry: stop at the edge until it comes, ride it standing still, and roll off at the other side.
  const deep = (f: Game['level']['ferries'][number]) => ({ a: f.from - f.prop.w / 2, b: f.to + f.prop.w / 2, l: f.prop.body.getPosition().x - f.prop.w / 2, r: f.prop.body.getPosition().x + f.prop.w / 2 });
  for (const f of g.level.ferries) {
    const { a, b, l, r } = deep(f), nose = x + Math.max(...g.vehicle.wheels.map((w) => w.spec.at[0] + w.spec.radius)) / ART, room = a - 0.3 - nose, aboard = x > l && x < r && Math.abs(g.vehicle.chassis.getPosition().y - f.prop.home.y) < 2;
    const stop = !air && ((room > -0.4 && room < Math.max(0, v.x) ** 2 / 5 + 0.6 && (l > a + 0.35 || f.prop.body.getLinearVelocity().x < -0.3)) || (aboard && r < b - 0.35));
    const drift = v.x - (aboard ? f.prop.body.getLinearVelocity().x : 0);
    if (stop) return g.vehicle.spec.engine.thrust ? { ...REST, throttle: clamp(-g.vehicle.aim - (drift > 0.1 ? 2.8 : 1.4), 0, 1), brake: clamp(g.vehicle.aim + (drift > 0.1 ? 2.8 : 1.4), 0, 1) } : { ...REST, brake: drift > 0.15 || g.vehicle.spec.engine.kick || !g.vehicle.spec.engine.torque ? (tilt < -0.12 ? 0.1 : 0.45) : 0.02, lean: tilt < -0.12 ? -1 : 0 };
    if (aboard || (room < 1.5 && x < a)) target = Math.min(target, aboard ? 4 : 3);
  }
  const lean = clamp(tilt * 2.5 + spin * 0.6, -1, 1), looping = tilt > 0.45;
  if (g.vehicle.spec.engine.unicycle && !air) return balancer(g, Math.min(target, 7), slope);
  // Crouch as something hard comes close, spring just before it. Over a bar the rider goes alone; anything else needs the wheels up too.
  const { hop, engine } = g.vehicle.spec, nose = x + Math.max(...g.vehicle.wheels.map((w) => w.spec.at[0] + w.spec.radius)) / ART;
  const sharp = (q: number) => bed(q + 0.06) - bed(q) > 0.05 || Math.min(h(q) - h(q + 0.2), bed(q) - bed(q + 0.2)) > 1.5;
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
  if (prop(v.x * 0.5, 'sign') || g.level.props.some((p) => p.kind === 'sign' && Math.abs(p.home.x - x) < 0.8)) stance = -1; // duck
  if (engine.thrust) { // the jet lifts the front over things, then the back, and otherwise just pushes
    const nose = g.vehicle.chassis.getAngle() - slope; let throttle = 0, brake = clamp(v.x - target, 0, 1);
    if (!air) { if (near(Math.max(1.1, v.x * 0.3))) { brake = 0.3; tip = nose < 0.22 ? -1 : 0; } else if (nose > 0.1 && (g.level.props.some((p) => p.kind === 'log' && Math.abs(p.body.getPosition().x - x) < 0.6) || g.level.heightAt(x + 0.4) - g.level.heightAt(x - 0.6) > 0.08)) { throttle = 0.6; brake = 0; tip = 1; } }
    const turn = (throttle * engine.thrust.aim[0] - brake * -engine.thrust.aim[1]) * DEG - g.vehicle.aim; // it stays where it is pointed
    return { ...REST, stance: stance || 0.2, throttle: clamp(turn * 8, 0, 1), brake: clamp(-turn * 8, 0, 1), lean: tip || 0.001 };
  }
  const go = !air && !looping && v.x < target && !(engine.kick && g.vehicle.stroke >= 0.5);
  return { ...REST, stance, throttle: go ? 1 : 0, brake: air ? 0 : clamp((v.x - target - 0.5) * 0.5, 0, 1), lean: tip };
}

export const SPEEDS = [7, 5, 9, 11, 4, 6, 8, 13, 3];
/** Tries one stretch, from a checkpoint to the next one or the finish. Returns the seconds it took, or null. */
export function stretch(level: LevelSpec, vehicle: keyof typeof VEHICLES, from: number, drive: (g: Game) => Controls, limit = 45, high = new Set<number>(), rider: keyof typeof RIDERS | '' = '') {
  const g = play(level, rider, vehicle); if (from) { g.checkpoint = from; g.respawn(); }
  while (g.rider.riding && g.time < limit) { if (g.finished || g.checkpoint > from) { g.level.routes.forEach((r, i) => r.used && high.add(i)); return g.time; } g.step(drive(g)); }
  return null;
}
