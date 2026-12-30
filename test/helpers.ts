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

/** On a pogo stick, the speed to aim for: short bounces up to the edge of a hole, then one long one over it. */
export function pace(g: Game, usual: number) {
  const { x } = g.vehicle.wheels[0].body.getPosition(), { points } = g.level, edge = points.findIndex((p, i) => p.x > x - 0.1 && points[i + 1] && p.y - points[i + 1].y > 1.5);
  const room = edge < 0 ? Infinity : points[edge].x - x; return room > 2.5 ? usual : room > 0.7 ? 0.8 : 2.6;
}
/** Tips a pogo stick so that it comes down where the next bounce needs it, stops the turning again, and pushes off every time. */
function bouncer(g: Game, speed = pace(g, 1.5)): Controls {
  const v = g.vehicle, w = v.wheels[0], o = w.body.getPosition(), l = v.load();
  const off = Math.atan2(l.x - o.x, l.y - o.y) + (l.vx - speed) * 0.05 + l.vx * 0.07;
  return { ...REST, lean: clamp(-off * 2 + v.chassis.getAngularVelocity() * 0.4, -1, 1), stance: !v.onGround(w) && l.vy < 0.5 ? -1 : 0 };
}
/** Keeps a unicycle under its rider, leaning into the speed it wants. */
function balancer(g: Game, target: number, slope: number): Controls {
  const l = g.vehicle.load(), o = g.vehicle.wheels[0].body.getPosition(), v = g.vehicle.wheels[0].body.getLinearVelocity(), h = l.y - o.y;
  const want = clamp((target - l.vx) * 0.05, -0.14, 0.14) + slope * 0.3, off = Math.atan2(l.x - o.x, h) + ((l.vx - v.x) / h) * 0.2 - want, push = clamp(off * 7 + slope * 2, -1, 1);
  return { ...REST, throttle: Math.max(0, push), brake: Math.max(0, -push), lean: clamp(-off * 5, -1, 1) };
}
/** `meant`: leaning on purpose, for a trick, and not to correct something. */
export type Meant = Controls & { meant?: boolean };
/** Which way to go: back to a plate that was passed without touching it, and back off a deck whose hatch has just opened; otherwise on. */
export function heading(g: Game): 1 | -1 {
  const { x, y } = g.vehicle.chassis.getPosition(), from = g.level.checkpoints[g.checkpoint], to = g.level.checkpoints[g.checkpoint + 1] ?? g.level.finish, here = g.level.props.filter((p) => p.home.x >= from && p.home.x <= to);
  return here.some((p) => (p.kind === 'hatch' && p.open) || (p.kind === 'plate' && !p.up && !p.open && g.level.live(p) && x > p.home.x + 0.3 && Math.abs(p.home.y - y) < 3)) ? -1 : 1;
}
/** Going back: under power where there is a reverse, turned round on a board, and otherwise just rolling. */
function retreat(g: Game): Controls {
  const v = g.vehicle, { engine, thrust } = { engine: v.spec.engine, thrust: v.spec.engine.thrust }, { x } = v.chassis.getPosition(), l = v.load(), reach = v.wheels[0].body.getPosition().y + 0.4, hatch = g.level.props.find((p) => p.kind === 'hatch' && p.open), bed = (q: number) => { const d = hatch ? q - hatch.body.getPosition().x : 9; return Math.max(g.level.under(q, reach), hatch && Math.abs(d) < hatch.w / 2 ? hatch.body.getPosition().y + d * Math.tan(hatch.body.getAngle()) : -Infinity); };
  const air = !v.wheels.some((w) => v.onGround(w)), slope = Math.atan2(bed(x + 0.3) - bed(x - 0.7), 1), tilt = wrap(v.chassis.getAngle() - clamp(slope, -0.6, 0.6)), lean = clamp(tilt * 2.5 + v.chassis.getAngularVelocity() * 0.6, -1, 1), c = { ...REST, lean: Math.abs(lean) > 0.15 ? lean : 0 };
  if (thrust) { const turn = (l.vx < -2 ? -0.6 : -Math.PI) - v.aim; return { ...c, throttle: clamp(turn * 8, 0, 1), brake: clamp(-turn * 8, 0, 1) }; }
  if (engine.reverse) return { ...c, brake: air || l.vx < -3 ? 0 : 1, throttle: !air && l.vx < -3.8 ? 0.6 : 0 };
  if (v.spec.turns) return v.way > 0 ? { ...c, brake: Math.abs(l.vx) < 0.4 && !air ? 1 : 0 } : { ...c, throttle: l.vx > -2 && !air && v.stroke < 0.5 ? 1 : 0, brake: l.vx < -2.6 && !air ? 0.5 : 0 };
  return { ...c, brake: l.vx < -2.2 && !air ? 0.6 : 0 };
}
/** On a skateboard: creeps up to the lip of a steep ramp on the tail and drops in. Null when there is no such thing to do. */
function dropIn(g: Game): Controls | null {
  const v = g.vehicle, { points } = g.level, w = v.wheels[0].body.getPosition().x, { x } = v.chassis.getPosition(); if (!v.spec.tail) return null;
  const lip = points.find((p, i) => p.x > w - 0.25 && p.x < x + 9 && points[i + 1]?.x - p.x > 0.1 && points[i + 1].x - p.x < 0.6 && points[i + 1].y - p.y < -0.75 * (points[i + 1].x - p.x) && Math.abs(points[i - 1].y - p.y) < 0.05); if (!lip) return null;
  const room = lip.x - x, up = v.chassis.getAngle() > 0.4;
  if (w > lip.x - 0.1) return v.chassis.getAngle() > 0.3 ? { ...REST, lean: 1 } : null;
  if (v.perched || (room < 1.5 && Math.abs(v.speed) < 0.4)) return { ...REST, lean: -1, throttle: v.perched === 1 && up ? 1 : 0 };
  return { ...REST, throttle: room > 2.5 && v.speed < Math.min(4, room * 0.4) && v.stroke < 0.5 ? 1 : 0, brake: clamp((v.speed - Math.sqrt(Math.max(0, room - 1.1) * 1.6)) * 2, 0, 1) };
}
/** The next railing: short ones are jumped alone, long ones ridden. */
function railing(g: Game): Controls | null {
  const v = g.vehicle, { x, y } = v.chassis.getPosition(), vx = Math.max(1, v.speed), rail = g.level.props.find((p) => p.kind === 'rail' && x < p.home.x + (p.w / 2) * Math.cos(p.home.a) && x > p.home.x - p.w / 2 - vx); if (!rail || !v.spec.grinds) return null;
  const start = rail.home.x - (rail.w / 2) * Math.cos(rail.home.a), long = rail.w > 1.5, d = (start - x - (long ? 0.4 : 0)) / vx, off = long ? 0.3 : 0.32;
  if (long && d < 0) { const tilt = wrap(v.chassis.getAngle() - rail.home.a); return y > rail.home.y + (x - rail.home.x) * Math.tan(rail.home.a) ? { ...REST, lean: Math.abs(tilt) > 0.2 ? clamp(tilt * 2 + v.chassis.getAngularVelocity() * 0.5, -1, 1) : 0 } : null; }
  if ((!long && !v.spec.hop?.free) || d < -0.1 || d > off + 0.35) return null;
  return { ...REST, stance: d > off ? -1 : 0, lean: long && d < off + 0.06 && d > off - 0.08 ? -1 : 0 };
}
/** What `person` should aim for on a pogo stick or unicycle: the usual speed, slower towards a closed gate, and back for a plate. */
export const aim = (usual: number) => (g: Game) => {
  if (heading(g) < 0) return -usual * 0.7; const { x } = g.vehicle.chassis.getPosition(), shut = g.level.props.find((p) => p.kind === 'gate' && !p.open && p.home.x > x && p.home.x < x + 3);
  return shut ? Math.min(usual, 1) : g.vehicle.spec.engine.pogo ? pace(g, usual) : usual;
};
/** Turns over backwards wherever there is air enough for it, and lands it. */
export function flipper(plan: (g: Game) => Controls): (g: Game) => Controls {
  let turned = 0, up = 0, before = -1;
  return (g) => { if (before < 0) before = g.flips;
    const { chassis, wheels } = g.vehicle, v = chassis.getLinearVelocity(), p = chassis.getPosition(), spin = chassis.getAngularVelocity(); if (g.flips > before || wheels.some((w) => g.vehicle.onGround(w))) { turned = up = 0; return plan(g); }
    turned += Math.abs(spin) / 120; up += 1 / 120; const drop = Math.max(0, p.y - g.level.under(p.x + v.x * 0.5, p.y) - 0.4), left = (v.y + Math.sqrt(v.y * v.y + 19.6 * drop)) / 9.8, togo = 2 * Math.PI - turned;
    if (up < 0.1 && left < 1) turned = 99; if (turned > 50) return plan(g); // too little air
    return { ...REST, lean: togo > (spin * spin) / 20 + 0.1 ? (Math.abs(spin) < (togo / Math.max(0.15, left)) * 1.1 ? -1 : 0) : Math.abs(spin) > 0.6 ? Math.sign(spin) : 0, meant: true } as Meant;
  };
}
/** The same rider, who backs off for a longer run-up when something is too steep, on anything with a reverse. */
export function stubborn(plan: (g: Game) => Controls, fast = 13): (g: Game) => Controls {
  let x = -99, since = 0, back = 0, rush = 0;
  return (g) => {
    const c = plan(g), p = g.vehicle.chassis.getPosition().x, t = g.time; if (!g.vehicle.spec.engine.reverse) return c;
    if (t < back) return { ...retreat(g) }; if (p > x + 0.4 || heading(g) < 0 || p < x - 3) { x = p; since = t; }
    if (t - since > 2.5) { back = t + 2.6; rush = back + 4; since = back + 3; x = -99; } return t < rush ? pilot(g, fast) : c;
  };
}
/** A steady, unimaginative rider: holds a speed and keeps the wheels in line with the ground ahead. */
export function pilot(g: Game, target: number): Controls {
  const back = heading(g) < 0; if (g.vehicle.spec.engine.pogo) return bouncer(g, back ? -1.2 : undefined);
  if (g.vehicle.spec.engine.unicycle && back && g.vehicle.onGround(g.vehicle.wheels[0])) return balancer(g, -2, 0);
  if (back) return retreat(g); if (g.vehicle.way < 0) return { ...REST, brake: 1 };
  const trick = dropIn(g) ?? railing(g); if (trick) return { ...trick, meant: true } as Meant;
  // A closed gate: slow down for it.
  const shut = g.level.props.find((p) => p.kind === 'gate' && !p.open && p.home.x > g.vehicle.chassis.getPosition().x && p.home.x < g.vehicle.chassis.getPosition().x + 14);
  if (shut) target = Math.min(target, Math.sqrt(Math.max(0.3, shut.home.x - g.vehicle.chassis.getPosition().x - 1.6) * (g.vehicle.spec.brake > 30 ? 3 : 1.6)) + 0.2);
  const { x } = g.vehicle.chassis.getPosition(), v = g.vehicle.chassis.getLinearVelocity(), ahead = Math.max(0.6, v.x * 0.35);
  // The surface a wheel would meet: the ground, or the planks of a bridge or seesaw over it.
  const reach = g.vehicle.wheels[0].body.getPosition().y + 0.4, flying = !g.vehicle.wheels.some((w) => g.vehicle.onGround(w));
  // About to come down on a raised road, or fast enough to reach one that starts level with this: look at that, not at the way underneath.
  const deck = g.level.routes.map((r) => r.top[0]).find((p) => { const t = (p.x - x) / Math.max(1, v.x); return t > 0 && t < 1.2 && (flying ? reach - 0.6 + v.y * t - 4.9 * t * t > p.y : v.x > 5.5 && p.y < reach - 0.3); });
  const bed = (q: number) => Math.max(g.level.under(q, reach), deck && q < deck.x ? deck.y : -Infinity);
  const h = (q: number) => g.level.props.reduce((top, p) => { const c = p.body.getPosition(), d = q - c.x; return ['plank', 'ramp', 'rotten', 'ferry', 'hatch'].includes(p.kind) && !p.open && Math.abs(d) < p.w / 2 ? Math.max(top, c.y + p.h / 2 + d * Math.tan(p.body.getAngle())) : top; }, bed(q));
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
  if (engine.torque > 250 && !engine.unicycle && !air && near(Math.max(1.6, v.x * 0.45))) tip = g.vehicle.chassis.getAngle() < 0.35 ? -1 : 0;
  if (prop(v.x * (g.vehicle.spec.holds ? 1.3 : 0.5), 'sign') || g.level.props.some((p) => p.kind === 'sign' && Math.abs(p.home.x - x) < 0.8)) stance = -1; // duck
  if (engine.thrust) { // the jet lifts the front over things, then the back, and otherwise just pushes
    const nose = g.vehicle.chassis.getAngle() - slope; let throttle = 0, brake = clamp(v.x - target, 0, 1);
    if (!air) { if (near(Math.max(1.1, v.x * 0.3))) { brake = 0.3; tip = nose < 0.22 ? -1 : 0; } else if (nose > 0.1 && (g.level.props.some((p) => p.kind === 'log' && Math.abs(p.body.getPosition().x - x) < 0.6) || g.level.heightAt(x + 0.4) - g.level.heightAt(x - 0.6) > 0.08)) { throttle = 0.6; brake = 0; tip = 1; } }
    const turn = (throttle * engine.thrust.aim[0] - brake * -engine.thrust.aim[1]) * DEG - g.vehicle.aim; // it stays where it is pointed
    return { ...REST, stance: stance || 0.2, throttle: clamp(turn * 8, 0, 1), brake: clamp(-turn * 8, 0, 1), lean: tip || 0.001 };
  }
  const go = !air && !looping && v.x < target && !(engine.kick && g.vehicle.stroke >= 0.5);
  return { ...REST, stance, throttle: go ? 1 : 0, brake: air ? 0 : clamp((v.x - target - (shut ? 0.1 : 0.5)) * 0.5, 0, 1), lean: tip };
}

export const SPEEDS = [7, 5, 9, 11, 4, 6, 8, 13, 3];
/** Tries one stretch, from a checkpoint to the next one or the finish. Returns the seconds it took, or null. */
export function stretch(level: LevelSpec, vehicle: keyof typeof VEHICLES, from: number, drive: (g: Game) => Controls, limit = 45, high = new Set<number>(), rider: keyof typeof RIDERS | '' = '') {
  const g = play(level, rider, vehicle); if (from) { g.checkpoint = from; g.respawn(); }
  while (g.rider.riding && g.time < limit) { if (g.finished || g.checkpoint > from) { g.level.routes.forEach((r, i) => r.used && high.add(i)); return g.time; } g.step(drive(g)); }
  return null;
}
/**
 * Rides a whole course the way a player does: comes off, tries again from the last checkpoint, until the finish or `most` crashes.
 * `driver` gives a fresh pair of hands for each try, for the stretch it is on. Returns how many crashes it took, or null.
 */
export function wholeRide(level: LevelSpec, vehicle: keyof typeof VEHICLES, driver: (stretch: number, attempt: number) => (g: Game) => Controls, most: number) {
  const g = play(level, '', vehicle); let n = 0, on = 0, since = 0, drive = driver(0, 0);
  while (!g.finished) {
    if (!g.rider.riding || g.time - since > 60) { if (++n > most) return null; g.respawn(); since = g.time; drive = driver(on, n); }
    if (g.checkpoint > on) { on = g.checkpoint; since = g.time; drive = driver(on, n); }
    g.step(drive(g));
  }
  return n;
}

export const COURSES = Object.fromEntries(Object.entries(import.meta.glob<LevelSpec>('../src/data/levels/*.json', { eager: true, import: 'default' })).map(([k, v]) => [k.replace(/.*\/|\.json/g, ''), v]));
export const ends = (level: LevelSpec) => level.build ? level.build.filter((p) => p[0] === 'mark').slice(1) : level.pieces.filter((p) => p[0] === 'checkpoint' || p[0] === 'finish');
/** Keys held for so many seconds: power (-1 is the brake), lean, stance, seconds. */
export type Press = [number, number, number, number];
/** Plays key presses back, frame by frame, until they run out, the rider is off or `stop` says so. */
export function playback(g: Game, way: Press[], stop: (frame: number, press: number) => boolean) {
  let frame = 0; for (let k = 0; k < way.length; k++) { const [go, lean, stance, time] = way[k]; for (let i = 0; i < seconds(time); i++, frame++) { if (!g.rider.riding || stop(frame, k)) return; g.step({ ...REST, throttle: Math.max(0, go), brake: Math.max(0, -go), lean, stance }); } }
}
export const seconds = (n: number) => Math.round(n * 120);
export const flat = course(['flat', 300], ['finish']);
/** Gives everything aboard a running start from x. */
export function launch(g: Game, speed = 7, x = 9) {
  const dx = x - g.focus.x; g.step({ ...REST, brake: 0.001 });
  for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(); b.setTransform({ x: p.x + dx, y: p.y }, b.getAngle()); b.setLinearVelocity({ x: speed, y: 0 }); }
  for (const w of g.vehicle.wheels) w.body.setAngularVelocity((-speed * ART) / w.spec.radius);
  if (x === 9) while (g.focus.x < 12) g.step(REST);
}
/** Holds the controls for n seconds. Foot power is pumped: one press for each kick. */
export const hold = (g: Game, n: number, c: Partial<Controls>) => { for (let i = 0; i < seconds(n); i++) g.step({ ...REST, ...c, throttle: g.vehicle.spec.engine.kick && g.vehicle.stroke >= 0.5 ? 0 : (c.throttle ?? 0) }); };
/** How far the lowest wheel is off the ground. */
export const lowest = (g: Game) => Math.min(...g.vehicle.wheels.map((w) => w.body.getPosition().y - w.spec.radius / ART));
