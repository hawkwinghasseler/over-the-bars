import { describe, expect, it } from 'vitest';
import quarry from '../src/data/levels/quarry.json';
import downhill from '../src/data/levels/downhill.json';
import scrapyard from '../src/data/levels/scrapyard.json';
import { reachFor } from '../src/sim/bodyplan';
import type { LevelSpec } from '../src/sim/level';
import { footholds, LIMBS, postureAt } from '../src/sim/rider';
import { type Controls, crewOf, HIT, REST } from '../src/sim/types';
import { add, ART, DEG, rot } from '../src/sim/units';
import { course, pilot, PLANS, play, RIDERS, VEHICLES } from './helpers';

type Id = keyof typeof VEHICLES;
const vehicles = Object.keys(VEHICLES) as Id[];
const seconds = (n: number) => Math.round(n * 120);
const flat = course(['flat', 300], ['finish']);
const KIDS = Object.values(VEHICLES).filter((v) => v.closed).flatMap((v) => crewOf(v));
/** Not everything has to manage every course: these are the ones the scripted rider cannot do. */
const TOO_MUCH: Record<string, Id[]> = { quarry: ['trolley', 'tub', 'soapbox', 'chair'], scrapyard: ['trolley', 'tub', 'soapbox', 'chair', 'pogo', 'skateboard'], downhill: ['pogo'] };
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
    for (const l of LIMBS) { expect(g.rider.body[l].getPosition().y).toBeGreaterThan(-0.5); expect(g.rider.body[l].getLinearVelocity().length()).toBeLessThan(1); }
  });
  it('jumping off keeps the total momentum', () => {
    const g = play(flat, '', vehicle);
    launch(g, 6, 8);
    const total = () => { let p = 0; for (let b = g.world.getBodyList(); b; b = b.getNext()) p += b.getMass() * b.getLinearVelocity().x; return p; }, before = total();
    g.crash('jumped');
    expect(total()).toBeCloseTo(before, 6); expect(g.crashes).toBe(1);
  });
  it.each([['quarry', quarry], ['scrapyard', scrapyard], ['downhill', downhill]])('can finish the %s, if it is meant to', (name, level) => {
    if (TOO_MUCH[name].includes(vehicle)) return;
    const done = [8, 7, 9, 6.5, 10].some((speed) => { const g = play(level as unknown as LevelSpec, '', vehicle); for (let i = 0; i < seconds(100) && !g.finished && g.crashes < 6; i++) { g.step(pilot(g, speed)); if (!g.rider.riding) g.respawn(); } return g.finished; });
    expect(done).toBe(true);
  });
});
it.each(driven)('the %s pulls away without throwing anyone', (vehicle) => {
  const g = play(flat, '', vehicle); hold(g, 6, { throttle: 1 });
  expect(g.rider.riding).toBe(true); expect(g.vehicle.speed).toBeGreaterThan({ chair: 1 }[vehicle as string] ?? 7);
});
it.each(['tub', 'soapbox'] as const)('the %s has no engine, only gravity and a brake', (vehicle) => {
  const g = play(flat, '', vehicle); hold(g, 4, { throttle: 1 }); expect(Math.abs(g.vehicle.speed)).toBeLessThan(0.1);
  const run = (brake: number) => { const h = play(downhill as unknown as LevelSpec, '', vehicle); hold(h, 4, { brake: 0 }); hold(h, 2, { brake }); return h.vehicle.speed; };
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

describe('balancing acts', () => {
  it('a pogo stick bounces higher for a well-timed push, and settles down without one', () => {
    const top = (push: boolean) => { const g = play(flat, '', 'pogo'); let high = 0; for (let i = 0; i < seconds(8); i++) { const c = pilot(g, 0); g.step({ ...c, stance: push ? c.stance : 0 }); if (i > seconds(4)) high = Math.max(high, lowest(g)); } return high; };
    const calm = top(false), keen = top(true); expect(calm).toBeLessThan(0.6); expect(keen).toBeGreaterThan(calm + 0.4);
  });
  it('a pogo stick goes the way it is aimed', () => { const go = (lean: number) => { const g = play(flat, '', 'pogo'), x = g.vehicle.load().x; hold(g, 1.6, { lean }); return g.vehicle.load().x - x; }; expect(go(0.5)).toBeGreaterThan(0.2); expect(go(-0.5)).toBeLessThan(-0.2); });
  it('a unicycle falls over if the player only pedals, and stays up if they balance', () => {
    const g = play(flat, '', 'unicycle'); hold(g, 8, { throttle: 1 }); expect(g.rider.riding).toBe(false);
    const h = play(flat, '', 'unicycle'); for (let i = 0; i < seconds(12); i++) h.step(pilot(h, 5)); expect(h.rider.riding).toBe(true); expect(h.focus.x).toBeGreaterThan(30);
  });
});
it('W and S move both riders of a tandem up and down', () => {
  const hips = (stance: number) => { const g = play(flat, '', 'tandem'); hold(g, 1, { stance }); return g.riders.map((r) => g.vehicle.chassis.getLocalPoint(r.body.torso.getPosition()).y); };
  const low = hips(-1), high = hips(1); for (const i of [0, 1]) expect(high[i] - low[i]).toBeGreaterThan(0.05);
});
it('the leaf blower is always on, and the throttle and brake only aim it', () => {
  const run = (c: Partial<Controls>) => { const g = play(flat, '', 'trolley'); g.step({ ...REST, lean: 0.01 }); hold(g, 2.4, c); return g; };
  expect(run({}).vehicle.speed).toBeGreaterThan(2); expect(run({ brake: 1 }).vehicle.speed).toBeLessThan(-0.5); expect(run({ throttle: 1 }).vehicle.aim).toBeCloseTo(70 * DEG, 2);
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
  const g = play(downhill as unknown as LevelSpec, rider, 'soapbox'); expect(g.rider.spec).toBe(RIDERS[rider]);
  for (let i = 0; i < seconds(90) && !g.finished && g.crashes < 6; i++) { g.step(pilot(g, 9)); if (!g.rider.riding) g.respawn(); } expect(g.finished).toBe(true);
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
    for (let i = 0; i < seconds(3); i++) { g.step(REST); const a = g.rider.body.torso.getPosition(), b = g.vehicle.chassis.getPosition(); far = Math.max(far, Math.hypot(a.x - b.x, a.y - b.y)); } expect(far).toBeGreaterThan(1);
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
