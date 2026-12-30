import { clumsy, person } from './person';
import { describe, expect, it } from 'vitest';
import { reachFor } from '../src/sim/bodyplan';
import { DECK, type LevelSpec } from '../src/sim/level';
import { PLACES } from '../src/view/places';
import { footholds, LIMBS, postureAt } from '../src/sim/rider';
import { type Controls, crewOf, HIT, REST } from '../src/sim/types';
import { add, ART, DEG, rot } from '../src/sim/units';
import { course, pace, pilot, PLANS, play, RIDERS, SPEEDS, stretch, VEHICLES, wholeRide } from './helpers';

type Id = keyof typeof VEHICLES;
const vehicles = Object.keys(VEHICLES) as Id[];
const seconds = (n: number) => Math.round(n * 120);
const flat = course(['flat', 300], ['finish']);
const KIDS = Object.values(VEHICLES).filter((v) => v.closed).flatMap((v) => crewOf(v));
const COURSES = Object.fromEntries(Object.entries(import.meta.glob<LevelSpec>('../src/data/levels/*.json', { eager: true, import: 'default' })).map(([k, v]) => [k.replace(/.*\/|\.json/g, ''), v]));
/** The steady speed that gets each vehicle through each stretch of the course made for it. `npx vite-node test/try.ts` prints them all. */
const OWN = {
  bicycle: [11, 7, 7, 8], motorbike: [8, 11, 9, 13, 13], skateboard: [9, 8, 8, 11], longboard: [7, 5, 7, 8], kickscooter: [6, 9, 7, 9], escooter: [6, 6, 9, 6], tandem: [9, 5, 9, 13], penny: [4, 8, 5, 4],
  chair: [8, 4, 6, 8], pogo: [1, 1, 1, 1], unicycle: [3, 3, 3, 3], tub: [5, 11, 6, 9], trolley: [6, 4, 9, 8], soapbox: [9, 8, 8, 8],
} as Record<Id, number[]>;
/** Who gets through each stretch between checkpoints, and at what steady speed. `npx vite-node test/courses.ts` prints the whole table. */
const WAYS: [string, Id, number[]][] = [['quarry', 'motorbike', [7, 7, 7, 7]], ['quarry', 'tandem', [5, 9, 9, 7]], ['quarry', 'bicycle', [5, 9, 9, 8]], ['scrapyard', 'motorbike', [7, 5, 7, 7]], ['scrapyard', 'escooter', [7, 5, 0, 5]], ['downhill', 'soapbox', [5, 7, 7, 7]], ['downhill', 'tub', [5, 7, 7, 7]], ['downhill', 'bicycle', [5, 7, 7, 7]], ['downhill', 'chair', [0, 7, 7, 7]]];
/** Balancing acts: holding one key down is not enough to stay on. */
const FIDDLY: Id[] = ['pogo', 'unicycle'];
const driven = vehicles.filter((v) => !FIDDLY.includes(v) && v !== 'trolley' && VEHICLES[v].engine.topSpeed > 0);
/** Gives everything aboard a running start from x. */
function launch(g: ReturnType<typeof play>, speed = 7, x = 9) {
  const dx = x - g.focus.x; g.step({ ...REST, brake: 0.001 });
  for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(); b.setTransform({ x: p.x + dx, y: p.y }, b.getAngle()); b.setLinearVelocity({ x: speed, y: 0 }); }
  for (const w of g.vehicle.wheels) w.body.setAngularVelocity((-speed * ART) / w.spec.radius);
  if (x === 9) while (g.focus.x < 12) g.step(REST);
}
/** Holds the controls for n seconds. Foot power is pumped: one press for each kick. */
const hold = (g: ReturnType<typeof play>, n: number, c: Partial<Controls>) => { for (let i = 0; i < seconds(n); i++) g.step({ ...REST, ...c, throttle: g.vehicle.spec.engine.kick && g.vehicle.stroke >= 0.5 ? 0 : (c.throttle ?? 0) }); };
const lowest = (g: ReturnType<typeof play>) => Math.min(...g.vehicle.wheels.map((w) => w.body.getPosition().y - w.spec.radius / ART));

describe.each(vehicles)('on the %s', (vehicle) => {
  it('every riding posture is within reach of the bars and pedals', () => {
    const spec = VEHICLES[vehicle];
    for (const place of [spec, ...(spec.crew ?? [])]) for (const [id, plan] of Object.entries(PLANS)) if (spec.only ? spec.only.includes(id) : spec.closed ? id === (place as { rider: string }).rider : !KIDS.includes(id))
      for (const lean of [-1, -0.5, 0, 0.5, 1]) for (const stance of [-1, -0.5, 0, 0.5, 1]) for (let crank = 0; crank < 6.3; crank += 0.4) {
        const p = postureAt(place.posture, lean, stance), at = `lean ${lean}, stance ${stance}, ${id}`, shoulder = add(p.hip, rot(plan.shoulder, (90 - p.lean) * DEG));
        if (place.grip) expect(reachFor(shoulder, place.grip, plan.uarm, plan.farm, -1).reach, `arms, ${at}`).toBeLessThan(0.995);
        for (const f of footholds({ spec: place, crank, size: plan.size })) expect(reachFor(p.hip, f, plan.thigh, plan.shin, 1).reach, `legs, ${at}, crank ${crank.toFixed(1)}`).toBeLessThan(0.995);
      }
  });
  it('stands still when nothing is pressed', () => {
    const g = play(flat, '', vehicle), x = g.focus.x;
    for (let i = 0; i < seconds(4); i++) g.step(REST);
    expect(g.rider.riding).toBe(true); expect(Math.abs(g.focus.x - x)).toBeLessThan(vehicle === 'pogo' ? 1.5 : 0.15);
  });
  it('can be pitched both ways in the air', () => {
    const spin = (lean: number) => { const g = play(course(['flat', 10], ['pit', 60, 40]), '', vehicle); launch(g); const a = g.vehicle.chassis.getAngle(); for (let i = 0; i < seconds(0.6); i++) g.step({ ...REST, lean }); return g.vehicle.chassis.getAngle() - a; };
    expect(spin(-1) - spin(1)).toBeGreaterThan(20 * DEG);
  });
  it.skipIf(VEHICLES[vehicle].closed)('hitting a wall throws the rider off, still moving, in one piece', () => {
    const g = play(course(['flat', 40], ['steps', 1, 30, 3]), '', vehicle);
    launch(g, 9, 30); while (g.rider.riding && g.time < 14) g.step({ ...REST });
    expect(g.rider.riding).toBe(false);
    let gap = 0;
    for (let i = 0; i < seconds(4); i++) { g.step(REST); for (const j of g.rider.joints) { const a = j.getAnchorA(), b = j.getAnchorB(); gap = Math.max(gap, Math.hypot(a.x - b.x, a.y - b.y)); } }
    expect(gap).toBeLessThan(0.2);
    for (const l of LIMBS) { expect(g.rider.body[l].getPosition().y).toBeGreaterThan(-0.5); expect(g.rider.body[l].getLinearVelocity().length()).toBeLessThan(1.3); } // some are still sliding to a stop
  });
  it('jumping off keeps the total momentum', () => {
    const g = play(flat, '', vehicle);
    launch(g, 6, 8);
    const total = () => { let p = 0; for (let b = g.world.getBodyList(); b; b = b.getNext()) p += b.getMass() * b.getLinearVelocity().x; return p; }, before = total();
    g.crash('jumped');
    expect(total()).toBeCloseTo(before, 6); expect(g.crashes).toBe(1);
  });
  it.each(Object.keys(COURSES))('does not get down the %s by itself', (name) => { // rolling along untouched, or holding power, is not enough
    const level = COURSES[name], ends = level.pieces.filter((p) => p[0] === 'checkpoint' || p[0] === 'finish');
    const made = vehicles.find((v) => VEHICLES[v].course === name); // a course made for a pogo stick may be easy on a motorbike
    for (const throttle of made && made !== vehicle ? [0] : [0, 1]) expect(ends.some((_, i) => stretch(level, vehicle, i, (g) => ({ ...REST, throttle, lean: g.time < 0.02 ? 0.01 : 0 }), 30) === null)).toBe(true);
  });
  it('never rights itself: dropped tilted forwards or back with hands off, nothing brings it level', () => {
    const turned = (tilt: number) => {
      const g = play(flat, '', vehicle), c = g.vehicle.chassis; g.step({ ...REST, lean: 0.001 }); for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(); b.setTransform({ x: p.x, y: p.y + 20 }, b.getAngle()); }
      g.step(REST); const o = c.getPosition().clone(), k = Math.cos(tilt), n = Math.sin(tilt);
      for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(), x = p.x - o.x, y = p.y - o.y; b.setTransform({ x: o.x + x * k - y * n, y: o.y + x * n + y * k }, b.getAngle() + tilt); b.setLinearVelocity({ x: 0, y: 0 }); b.setAngularVelocity(0); }
      const a = c.getAngle(); hold(g, 1, {}); expect(g.cause).toBe(null); return c.getAngle() - a;
    };
    expect(turned(-40 * DEG) - turned(40 * DEG)).toBeLessThan(5 * DEG); // positive would mean both turn back towards level
  });
  it('the riders look where they are going', () => {
    const g = play(flat, '', vehicle); hold(g, 3, {}); if (vehicle !== 'pogo') for (const q of g.riders) expect(Math.abs(q.body.head.getAngle() - 90 * DEG)).toBeLessThan(12 * DEG);
  });
});
describe.each(WAYS)('the way through the %s on the %s', (name, vehicle, at) => {
  it.each(at.map((speed, i) => [i + 1, speed]).filter(([, speed]) => speed))('stretch %i at %i m/s', (n, speed) => { expect(stretch(COURSES[name], vehicle, n - 1, (g) => pilot(g, speed))).not.toBeNull(); });
});
it.each([['quarry', 'motorbike', 0, 9], ['quarry', 'motorbike', 1, 9], ['scrapyard', 'motorbike', 1, 9], ['scrapyard', 'motorbike', 3, 9], ['downhill', 'motorbike', 0, 9], ['downhill', 'motorbike', 2, 9]] as const)('fast enough, stretch of the %s on the %s: %i can be ridden on the raised road', (name, vehicle, i, speed) => {
  const high = new Set<number>(); for (const v of [speed, 7, 8, 11, 13]) stretch(COURSES[name], vehicle, i, (g) => pilot(g, v), 30, high); expect(high.size).toBeGreaterThan(0);
});
describe.each(vehicles)('the course made for the %s', (vehicle) => {
  const spec = VEHICLES[vehicle], level = COURSES[spec.course!], at = OWN[vehicle], one = spec.engine.pogo || spec.engine.unicycle;
  it('is its own, and has a place drawn for it', () => { expect(level).toBeDefined(); expect(vehicles.filter((v) => VEHICLES[v].course === spec.course)).toEqual([vehicle]); expect(Object.keys(PLACES)).toContain(level.place); });
  it.each(at.map((speed, i) => [i + 1, speed]))('stretch %i can be finished', (n, speed) => { expect(stretch(level, vehicle, n - 1, (g) => pilot(g, speed), 90)).not.toBeNull(); });
  it('someone reacting late gets from start to finish, trying again from the checkpoints', () => { // far fewer crashes than allowed here; the skateboard is the hardest, at 25 to 40
    expect(level.pieces.filter((p) => p[0] === 'checkpoint' || p[0] === 'finish').length).toBe(at.length);
    const ride = (seed: number) => wholeRide(level, vehicle, (i, n) => (one ? person(seed * 100 + n, spec.engine.pogo ? (g) => pace(g, 1.2) : 3) : clumsy(seed * 100 + n, (g) => pilot(g, at[i]))), vehicle === 'skateboard' ? 80 : 40);
    expect([1, 2, 3].some((seed) => ride(seed) !== null)).toBe(true);
  });
});
describe('somersaults', () => {
  /** Rides a stretch of the trials course and turns over backwards off the big ramp. */
  const loop = (from: number) => {
    let flips = 0, turned = 0, up = 0; const done = stretch(COURSES.trials, 'motorbike', from, (g) => {
      const { chassis, wheels } = g.vehicle, v = chassis.getLinearVelocity(), p = chassis.getPosition(), spin = chassis.getAngularVelocity(); flips = g.flips; if (wheels.some((w) => g.vehicle.onGround(w))) { turned = up = 0; return pilot(g, 13); }
      turned += Math.abs(spin) / 120; up += 1 / 120; const drop = Math.max(0, p.y - g.level.under(p.x + v.x * 0.5, p.y) - 0.4), left = (v.y + Math.sqrt(v.y * v.y + 19.6 * drop)) / 9.8, togo = 2 * Math.PI - turned;
      if (up < 0.1 && left < 1) turned = 99; if (turned > 50) return pilot(g, 13); // too little air
      return { ...REST, lean: togo > (spin * spin) / 14 + 0.1 ? (Math.abs(spin) < (togo / Math.max(0.15, left)) * 1.1 ? -1 : 0) : Math.abs(spin) > 0.6 ? Math.sign(spin) : 0 };
    }, 40); return { flips, done };
  };
  it.each([2, 5])('a backflip off the ramp in stretch %i of the trials course can be landed, and counts', (n) => { const { flips, done } = loop(n - 1); expect(flips).toBe(1); expect(done).not.toBeNull(); });
  it('riding normally is not a flip', () => { const g = play(COURSES.trials, '', 'motorbike'); while (g.rider.riding && g.time < 12) g.step(pilot(g, 8)); expect(g.flips).toBe(0); });
});
describe('obstacles', () => {
  it('a rotten plank holds for a moment and then drops', () => { const g = play(course(['flat', 6], ['rotten', 6, 6], ['flat', 20]), '', 'bicycle'); hold(g, 6, { throttle: 0.3 }); expect(g.level.props.filter((p) => p.body.getPosition().y < -1).length).toBeGreaterThan(0); g.respawn(); expect(g.level.props.every((p) => Math.abs(p.body.getPosition().y) < 0.1)).toBe(true); });
  it('a ferry goes across and comes back', () => { const g = play(course(['flat', 20], ['ferry', 9, 3, 4], ['flat', 20]), '', 'bicycle'), { prop, from, to } = g.level.ferries[0]; hold(g, 2, {}); expect(prop.body.getPosition().x).toBeCloseTo(to, 1); hold(g, 2, {}); expect(prop.body.getPosition().x).toBeCloseTo(from, 1); });
  it('ducking gets under a sign that hits a rider sitting up', () => { const run = (stance: number) => { const g = play(course(['flat', 16], ['sign', 1.8], ['flat', 30]), '', 'escooter'); while (g.rider.riding && g.focus.x < 22 && g.time < 20) g.step({ ...REST, throttle: g.vehicle.speed < 6 ? 0.5 : 0, stance }); return g.rider.riding; }; expect(run(-1)).toBe(true); expect(run(0)).toBe(false); });
});
describe('pedals', () => {
  const coast = (vehicle: Id, speed: number, c: Partial<Controls>) => { const g = play(flat, '', vehicle); launch(g, speed); const v = g.vehicle.speed, a = g.vehicle.crank; hold(g, 1, c); return { gain: g.vehicle.speed - v, turned: Math.abs(g.vehicle.crank - a), g }; };
  it.each(['bicycle', 'tandem'] as const)('on the %s, legs cannot push past their top speed, and spin free', (vehicle) => {
    const slow = coast(vehicle, 5, { throttle: 1 }), fast = coast(vehicle, 13, { throttle: 1 }), idle = coast(vehicle, 13, {});
    expect(slow.gain).toBeGreaterThan(0.5); expect(Math.abs(fast.gain - idle.gain)).toBeLessThan(0.15); expect(fast.turned).toBeLessThan(13); expect(fast.turned).toBeGreaterThan(8); expect(idle.turned).toBe(0);
  });
  it('too fast on the penny-farthing, the feet come off and there is no power until it slows', () => {
    const fast = coast('penny', 11, { throttle: 1 }); expect(fast.g.vehicle.lifted).toBe(1); expect(fast.gain).toBeLessThan(0.05); expect(fast.g.rider.riding).toBe(true);
    const slow = coast('penny', 5, { throttle: 1 }); expect(slow.g.vehicle.lifted).toBe(0); expect(slow.gain).toBeGreaterThan(0.3);
  });
});
it.each(['tub', 'trolley', 'soapbox'] as const)('in the %s, a posture stays until it is changed', (vehicle) => {
  const hip = (g: ReturnType<typeof play>) => g.vehicle.chassis.getLocalPoint(g.rider.body.torso.getPosition()).y, g = play(flat, '', vehicle); hold(g, 1, {}); const middle = hip(g);
  hold(g, 0.6, { stance: 1 }); hold(g, 1.5, {}); expect(hip(g)).toBeGreaterThan(middle + 0.015); hold(g, 0.4, { stance: -1 }); hold(g, 1.5, {}); expect(Math.abs(hip(g) - middle)).toBeLessThan(0.02);
});
it.each(driven)('the %s pulls away without throwing anyone', (vehicle) => {
  const g = play(flat, '', vehicle); hold(g, 6, { throttle: 1 });
  expect(g.rider.riding).toBe(true); expect(g.vehicle.speed).toBeGreaterThan({ chair: 1 }[vehicle as string] ?? 7);
});
it.each(['tub', 'soapbox'] as const)('the %s has no engine, only gravity and a brake', (vehicle) => {
  const g = play(flat, '', vehicle); hold(g, 4, { throttle: 1 }); expect(Math.abs(g.vehicle.speed)).toBeLessThan(0.1);
  const run = (brake: number) => { const h = play(COURSES.downhill, '', vehicle); hold(h, 4, { brake: 0 }); hold(h, 2, { brake }); return h.vehicle.speed; };
  expect(run(0)).toBeGreaterThan(3); expect(run(1)).toBeLessThan(run(0) - 1.5);
});

describe('leaving the ground', () => {
  /** Rolls along, crouches, and lets go with the given lean. */
  const spring = (vehicle: Id, lean = 0) => {
    const g = play(flat, '', vehicle); let wheels = 0, alone = 0, shins = 0; hold(g, 2.5, { throttle: 1 }); hold(g, 0.3, { stance: -1 }); hold(g, 0.1, { stance: -1, lean });
    for (let i = 0; i < seconds(2); i++) { g.step({ ...REST, lean: i < 8 ? lean : 0 }); wheels = Math.max(wheels, lowest(g)); if (g.rider.aloft) alone++; shins = Math.max(shins, Math.min(...(['shin_n', 'shin_f'] as const).map((n) => g.rider.body[n].getWorldPoint({ x: g.rider.plan.shin / ART, y: 0 }).y))); }
    return { g, wheels, alone: alone / 120, shins };
  };
  it.each(['skateboard', 'longboard'] as const)('straight up off the %s, the rider goes alone and lands back on it', (vehicle) => {
    const { g, wheels, alone, shins } = spring(vehicle);
    expect(alone).toBeGreaterThan(0.3); expect(wheels).toBeLessThan(0.1); expect(shins).toBeGreaterThan(0.6); expect(g.rider.riding).toBe(true); expect(g.rider.aloft).toBe(false); expect(g.vehicle.speed).toBeGreaterThan(3);
  });
  it.each(['skateboard', 'longboard'] as const)('leaning back, the %s comes along', (vehicle) => {
    const { g, wheels, alone } = spring(vehicle, -1);
    expect(alone).toBe(0); expect(wheels).toBeGreaterThan(0.14); expect(g.rider.riding).toBe(true);
  });
  it.each(['skateboard', 'longboard'] as const)('jumping off the %s clears a bar that the board rolls under', (vehicle) => {
    const g = play(course(['flat', 18], ['hurdle', 0.4], ['flat', 30]), '', vehicle), bar = g.level.props[0].body, y = bar.getPosition().y; let alone = false;
    while (g.focus.x < 24 && g.time < 15) { g.step(pilot(g, 6)); alone ||= g.rider.aloft; }
    expect(alone).toBe(true); expect(g.rider.riding).toBe(true); expect(bar.getPosition().y).toBeCloseTo(y, 3);
  });
  it.each(['skateboard', 'longboard'] as const)('back on the %s, the rider stands as before and can jump as well again', (vehicle) => {
    const g = play(course(['flat', 200]), '', vehicle), { body } = g.rider, board = g.vehicle.chassis; hold(g, 2, REST);
    const pose = () => ({ hip: board.getLocalPoint(body.torso.getPosition()).y, chest: body.torso.getAngle() - board.getAngle(), knee: body.shin_f.getAngle() - body.thigh_f.getAngle() }), before = pose(), air: number[] = [];
    for (let n = 0; n < 3; n++) {
      hold(g, 0.4, { stance: -1 }); let up = 0; for (let i = 0; i < seconds(3); i++) { g.step(REST); up += +g.rider.aloft; } air.push(up / 120);
      const now = pose(); expect(g.rider.riding).toBe(true); expect(Math.abs(now.hip - before.hip)).toBeLessThan(0.03); expect(Math.abs(now.chest - before.chest)).toBeLessThan(0.1); expect(Math.abs(now.knee - before.knee)).toBeLessThan(0.15);
    }
    expect(Math.min(...air)).toBeGreaterThan(0.3);
  });
  it('without a board under them, the rider does not land on one', () => {
    const g = play(flat, '', 'skateboard'); hold(g, 2, { throttle: 1 }); hold(g, 0.3, { stance: -1 });
    while (!g.rider.aloft) g.step(REST);
    g.vehicle.chassis.setLinearVelocity({ x: 0, y: 0 }); for (const w of g.vehicle.wheels) { w.body.setLinearVelocity({ x: 0, y: 0 }); w.body.setAngularVelocity(0); }
    hold(g, 2, {}); expect(g.rider.riding).toBe(false);
  });
  it.each(['kickscooter', 'chair'] as const)('the %s hops with its rider on', (vehicle) => { const { g, wheels, alone } = spring(vehicle); expect(alone).toBe(0); expect(wheels).toBeGreaterThan(0.15); expect(g.rider.riding).toBe(true); });
  it.each(['motorbike', 'escooter', 'tandem', 'penny', 'tub', 'trolley', 'soapbox'] as const)('the %s cannot jump', (vehicle) => { expect(spring(vehicle).wheels).toBeLessThan(0.06); });
  it('nothing happens in mid-air: the push comes from the ground', () => {
    const height = (stance: number) => { const g = play(course(['flat', 10], ['pit', 60, 40]), '', 'kickscooter'); launch(g); for (let i = 0; i < seconds(0.7); i++) g.step({ ...REST, stance: i < seconds(0.3) ? stance : 0 }); return g.vehicle.load().y; };
    expect(height(-1)).toBeCloseTo(height(0), 1);
  });
});

describe('someone at a keyboard, reacting late', () => {
  const last = (vehicle: 'unicycle' | 'pogo', delay: number, seed: number) => { const g = play(flat, '', vehicle), p = person(seed, vehicle === 'pogo' ? 1.2 : 3, delay); while (g.rider.riding && g.time < 20) g.step(p(g)); return g; };
  it.each([['unicycle', 0.3], ['pogo', 0.25]] as const)('can keep going on the %s', (vehicle, delay) => { for (const seed of [1, 2, 3]) { const g = last(vehicle, delay, seed); expect(g.rider.riding, `try ${seed}`).toBe(true); expect(g.focus.x).toBeGreaterThan(6); } });
  it('can slow a pogo stick down again after leaning into it', () => {
    let tries = 0, stopped = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const g = play(flat, '', 'pogo'), go = person(seed, 9), stop = person(seed + 50, 0, 0.25); while (g.rider.riding && g.time < 20 && g.vehicle.load().vx < 1.8) g.step(go(g));
      if (!g.rider.riding || g.time >= 20) continue; tries++;
      const t = g.time; while (g.rider.riding && g.time < t + 6 && g.vehicle.load().vx > 0.6) g.step(stop(g)); const slow = g.vehicle.load().vx <= 0.6, u = g.time; while (g.rider.riding && g.time < u + 2) g.step(stop(g)); if (slow && g.rider.riding) stopped++;
    }
    expect(tries).toBeGreaterThan(5); expect(stopped).toBeGreaterThanOrEqual(tries - 1); // was 1 in 10
  });
  it('can hop the unicycle, holding on to the seat', () => {
    const g = play(flat, '', 'unicycle'), p = person(2, 1), { chassis, wheels, spec } = g.vehicle, at = spec.hop!.grab!; while (g.time < 2) g.step(p(g));
    for (let n = 0; n < 4; n++) {
      const until = g.time + 5; let crouched = 0; // waits to be fairly upright: from a deep lean there is no jumping
      while (g.time < until && (crouched < seconds(0.35) || Math.abs(chassis.getAngle()) > 12 * DEG)) { g.step({ ...p(g), stance: -1 }); crouched++; }
      for (const arm of ['farm_n', 'farm_f'] as const) { const h = g.rider.body[arm].getWorldPoint({ x: g.rider.plan.farm / ART, y: 0 }), s = chassis.getWorldPoint({ x: at[0] / ART, y: at[1] / ART }); expect(Math.hypot(h.x - s.x, h.y - s.y)).toBeLessThan(0.08); }
      let high = 0; for (let i = 0; i < seconds(1.5); i++) { g.step(p(g)); high = Math.max(high, wheels[0].body.getPosition().y - wheels[0].spec.radius / ART); }
      expect(high).toBeGreaterThan(0.2); expect(g.rider.riding).toBe(true);
    }
  });
  it.each(['unicycle', 'pogo'] as const)('has a few seconds before the %s falls over, but it does fall', (vehicle) => { const g = play(flat, '', vehicle); g.step({ ...REST, lean: 0.001 }); while (g.rider.riding && g.time < 20) g.step(REST); expect(g.time).toBeGreaterThan(3); expect(g.rider.riding).toBe(false); });
});
it.each(vehicles)('heads do not nod by themselves on the %s', (vehicle) => {
  const g = play(flat, '', vehicle); hold(g, 1.5, {}); let most = 0;
  for (let i = 0; i < seconds(1.5); i++) { g.step(REST); for (const r of g.riders) most = Math.max(most, Math.abs(r.body.head.getAngularVelocity() - r.body.torso.getAngularVelocity())); }
  expect(most).toBeLessThan(0.3); // the children's reached 6.6
});
it.each(['skateboard', 'kickscooter'] as const)('on the %s, the kick comes from a nearly straight leg', (vehicle) => {
  const g = play(flat, '', vehicle), knee = (s: 'n' | 'f') => 180 - Math.abs(g.rider.body[`shin_${s}`].getAngle() - g.rider.body[`thigh_${s}`].getAngle()) / DEG, seen: number[] = [];
  hold(g, 1.5, {}); expect(knee('f')).toBeGreaterThan(115); for (let i = 0; i < seconds(0.6); i++) { g.step({ ...REST, throttle: 1 }); if (g.vehicle.kicking === 1 && g.vehicle.push > 100) seen.push(knee('n')); }
  expect(Math.min(...seen)).toBeGreaterThan(130); // was about 103, a squat
});
it('the penny-farthing has its weight well behind the front wheel', () => { const g = play(flat, '', 'penny'), l = g.vehicle.load(), w = g.vehicle.wheels[0]; expect(Math.atan2(w.body.getPosition().x - l.x, l.y) / DEG).toBeGreaterThan(9); });

it.each(vehicles)('left alone in the air at full power, the %s does not shoot off when it lands', (vehicle) => {
  const g = play(flat, '', vehicle), v = g.vehicle; hold(g, 0.5, { lean: 0.001 });
  for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(); b.setTransform({ x: p.x, y: p.y + 4 }, b.getAngle()); b.setLinearVelocity({ x: 5, y: 1 }); }
  for (const w of v.wheels) w.body.setAngularVelocity((-5 * ART) / w.spec.radius);
  for (let i = 0; i < seconds(0.6); i++) g.step({ ...REST, throttle: 1 }); g.step({ ...REST, throttle: 1, eject: true });
  let top = 0; for (let i = 0; i < seconds(4); i++) { g.step(REST); top = Math.max(top, v.chassis.getLinearVelocity().length()); }
  expect(top).toBeLessThan(14); // it falls at 9; the unicycle used to reach 100
});

describe('balancing acts', () => {
  it('a pogo stick bounces higher for a well-timed push, and settles down without one', () => {
    const top = (push: boolean) => { const g = play(flat, '', 'pogo'); let high = 0; for (let i = 0; i < seconds(8); i++) { const c = pilot(g, 0); g.step({ ...c, stance: push ? c.stance : 0 }); if (i > seconds(4)) high = Math.max(high, lowest(g)); } return high; };
    const calm = top(false), keen = top(true); expect(calm).toBeLessThan(0.6); expect(keen).toBeGreaterThan(calm + 0.4);
  });
  it('a pogo stick goes the way it is aimed', () => { const go = (lean: number) => { const g = play(flat, '', 'pogo'), x = g.vehicle.load().x; hold(g, 1.6, { lean }); return g.vehicle.load().x - x; }; expect(go(0.5)).toBeGreaterThan(0.2); expect(go(-0.5)).toBeLessThan(-0.2); });
  it('a unicycle falls over if the player only pedals, and stays up if they balance', () => {
    const g = play(flat, '', 'unicycle'); hold(g, 8, { throttle: 1 }); expect(g.rider.riding).toBe(false);
    const h = play(flat, '', 'unicycle'); for (let i = 0; i < seconds(12); i++) h.step(pilot(h, 5)); expect(h.rider.riding).toBe(true); expect(h.focus.x).toBeGreaterThan(15);
  });
});
it('W and S move both riders of a tandem up and down', () => {
  const hips = (stance: number) => { const g = play(flat, '', 'tandem'); hold(g, 1, { stance }); return g.riders.map((r) => g.vehicle.chassis.getLocalPoint(r.body.torso.getPosition()).y); };
  const low = hips(-1), high = hips(1); for (const i of [0, 1]) expect(high[i] - low[i]).toBeGreaterThan(0.05);
});
it('the leaf blower is always on, and the throttle and brake only aim it', () => {
  const run = (c: Partial<Controls>) => { const g = play(flat, '', 'trolley'); g.step({ ...REST, lean: 0.01 }); hold(g, 2.4, c); return g; };
  expect(run({}).vehicle.speed).toBeGreaterThan(2); expect(run({ brake: 1 }).vehicle.aim).toBeCloseTo(-180 * DEG, 2);
  const g = run({ throttle: 1 }), { aim } = g.vehicle; expect(aim).toBeCloseTo(70 * DEG, 2); hold(g, 2, {}); expect(g.vehicle.aim).toBe(aim); // and it stays there
});
describe.each(['skateboard', 'kickscooter', 'chair'] as const)('kicking the %s along', (vehicle) => {
  /** Speed after one press, held for so long. */
  const press = (seconds_: number, throttle = 1, analog = false) => { const g = play(flat, '', vehicle); let kicks = 0, was = false, fast = 0; for (let i = 0; i < seconds(2.5); i++) { g.step({ ...REST, analog, throttle: i < seconds(seconds_) ? throttle : 0 }); const on = g.vehicle.push > 0; if (on && !was) kicks++; was = on; fast = Math.max(fast, g.vehicle.speed); } return { kicks, fast }; };
  it('one press is one kick, however long it is held', () => { expect(press(2.4).kicks).toBe(1); expect(press(0.05).kicks).toBe(1); });
  it('on a key, holding longer kicks harder', () => { const [a, b, c] = [0.08, 0.2, 0.6].map((t) => press(t).fast); expect(b).toBeGreaterThan(a * 1.2); expect(c).toBeGreaterThan(b * 1.2); });
  it('on a trigger, pulling further kicks harder and the time does not matter', () => {
    expect(press(0.5, 1, true).fast).toBeGreaterThan(press(0.5, 0.4, true).fast * 1.6); expect(press(0.1, 0.7, true).fast).toBeCloseTo(press(1, 0.7, true).fast, 2);
  });
});
it.each(['colander', 'shark'] as const)('%s can drive the soapbox down the hill', (rider) => {
  expect(play(COURSES.downhill, rider, 'soapbox').rider.spec).toBe(RIDERS[rider]);
  for (const i of [0, 1, 2, 3]) expect(SPEEDS.some((v) => stretch(COURSES.downhill, 'soapbox', i, (g) => pilot(g, v), 30, undefined, rider) !== null), `stretch ${i + 1}`).toBe(true);
});
describe('after a spill the vehicle is solid', () => {
  /** Parts of the riders that touch the vehicle, and the deepest any of them sinks in. */
  const watch = (g: ReturnType<typeof play>, n: number) => {
    const parts = new Set<string>(); let deep = 0;
    for (let i = 0; i < seconds(n); i++) { g.step(REST); for (const r of g.riders) for (const l of LIMBS) for (let c = r.body[l].getContactList(); c; c = c.next) { const o = c.contact; if (!o.isTouching() || !o.isEnabled() || ![o.getFixtureA(), o.getFixtureB()].some((f) => f.getFilterCategoryBits() === HIT.vehicle)) continue; parts.add(l.split('_')[0]); deep = Math.max(deep, -Math.min(0, ...(o.getWorldManifold(null)?.separations ?? []))); } }
    return { parts, deep };
  };
  it.each(['tub', 'trolley', 'soapbox'] as const)('a limp rider stays inside the %s', (vehicle) => {
    const g = play(flat, '', vehicle); hold(g, 0.5, {}); g.crash('body'); const { deep } = watch(g, 4); expect(deep).toBeLessThan(0.04);
    for (const r of g.riders) { const p = g.vehicle.chassis.getLocalPoint(r.body.torso.getPosition()); expect(p.y).toBeGreaterThan(0.02); expect(Math.abs(p.x)).toBeLessThan(0.75); }
  });
  it.each(['bicycle', 'motorbike', 'tandem', 'penny'] as const)('the %s stops the head and torso but lets the limbs through', (vehicle) => {
    const g = play(flat, '', vehicle); hold(g, 0.5, {}); g.crash('body'); const { parts, deep } = watch(g, 4);
    expect(parts.has('torso')).toBe(true); expect([...parts].filter((p) => p !== 'torso' && p !== 'head')).toEqual([]); expect(deep).toBeLessThan(0.04);
  });
  it.each(vehicles)('coming off the %s does not fling anyone', (vehicle) => {
    const g = play(flat, '', vehicle); hold(g, 0.5, {}); g.crash('body'); let fast = 0;
    for (let i = 0; i < seconds(0.25); i++) { g.step(REST); for (const r of g.riders) fast = Math.max(fast, r.body.torso.getLinearVelocity().length()); } expect(fast).toBeLessThan(3.5);
  });
  it.each(vehicles)('bailing out of the %s gets clear of it', (vehicle) => {
    const g = play(flat, '', vehicle); launch(g, 6, 8); g.crash('jumped'); let far = 0;
    for (let i = 0; i < seconds(3); i++) { g.step(REST); const a = g.rider.body.torso.getPosition(), b = g.vehicle.chassis.getPosition(); far = Math.max(far, Math.hypot(a.x - b.x, a.y - b.y)); } expect(far).toBeGreaterThan(0.9);
  });
});
it.each(['tandem', 'trolley'] as const)('on the %s, if one goes both go', (vehicle) => { const g = play(flat, '', vehicle); g.crash('jumped'); expect(g.riders.length).toBe(2); expect(g.riders.every((r) => !r.riding)).toBe(true); });
it('every vehicle has a rider of its own', () => { const all = vehicles.filter((v) => !VEHICLES[v].only).flatMap((v) => crewOf(VEHICLES[v])); expect(new Set(all).size).toBe(all.length); expect(new Set(all)).toEqual(new Set(Object.keys(RIDERS))); });
it.each(vehicles.filter((v) => VEHICLES[v].legs && v !== 'pogo'))('standing on the %s, the knees soak up a 3 m drop', (vehicle) => {
  const g = play(flat, '', vehicle), hip = () => g.vehicle.chassis.getLocalPoint(g.rider.body.torso.getPosition()).y;
  for (let i = 0; i < seconds(2); i++) g.step(REST);
  const standing = hip(); let low = standing, pull = 0;
  for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(); b.setTransform({ x: p.x, y: p.y + 3 }, b.getAngle()); b.setAwake(true); }
  for (let i = 0; i < seconds(3); i++) { g.step(REST); low = Math.min(low, hip()); pull = Math.max(pull, g.rider.strain.seat); }
  expect(g.rider.riding).toBe(true); expect(standing - low).toBeGreaterThan(0.2); expect(pull).toBeLessThan(4500); // stiff legs took 5500 N
  expect(Math.abs(hip() - standing)).toBeLessThan(0.03);
});
it.each(['skateboard', 'kickscooter'] as const)('the %s is only pushed while the foot is on the ground', (vehicle) => {
  const g = play(flat, '', vehicle); let pushes = 0;
  for (let i = 0; i < seconds(3); i++) { hold(g, 1 / 120, { throttle: 1 }); if (g.vehicle.push > 0) { pushes++; expect(g.vehicle.stroke).toBeLessThan(0.51); } }
  expect(pushes).toBeGreaterThan(60);
});
it('ending up on its back counts as a fall', () => {
  const g = play(flat, '', 'skateboard'), c = g.vehicle.chassis; hold(g, 0.5, {});
  for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(), o = c.getPosition().clone(); if (b !== c) b.setTransform({ x: o.x - (p.y - o.y), y: o.y + (p.x - o.x) + 0.3 }, b.getAngle() + Math.PI / 2); }
  c.setTransform({ x: c.getPosition().x, y: c.getPosition().y + 0.3 }, c.getAngle() + Math.PI / 2); hold(g, 4, {}); expect(g.rider.riding).toBe(false);
});
it.each(Object.keys(COURSES).filter((name) => COURSES[name].pieces.some((p) => p[0] === 'route')))('there is room to ride under every raised route of the %s', (name) => {
  const g = play(COURSES[name], '', 'bicycle');
  for (const { top } of g.level.routes) for (const p of top.slice(1)) if (p.x > top[0].x + 3) expect(p.y - DECK - g.level.heightAt(p.x), `at ${p.x.toFixed(0)}`).toBeGreaterThan(1.95);
});
it('crates smash, and are back for the next try', () => {
  const g = play(course(['flat', 25], ['crates', 2, 2, 0.35], ['flat', 40]), 'racer', 'motorbike');
  while (g.focus.x < 32 && g.time < 15) g.step({ ...REST, throttle: 1 });
  expect(g.level.props.some((p) => !p.body.isActive())).toBe(true);
  g.respawn(); expect(g.level.props.every((p) => p.body.isActive())).toBe(true);
});
it('starting again leaves nothing behind', () => {
  const g = play(flat, 'casual', 'bicycle'), n = g.world.getBodyCount(), j = g.world.getJointCount();
  for (let i = 0; i < 5; i++) { for (let k = 0; k < 60; k++) g.step({ ...REST, throttle: 1 }); g.crash('jumped'); g.respawn(); }
  expect([g.world.getBodyCount(), g.world.getJointCount()]).toEqual([n, j]);
});
