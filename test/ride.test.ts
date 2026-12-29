import { describe, expect, it } from 'vitest';
import quarry from '../src/data/levels/quarry.json';
import scrapyard from '../src/data/levels/scrapyard.json';
import { reachFor } from '../src/sim/bodyplan';
import type { LevelSpec } from '../src/sim/level';
import { footholds, LIMBS, postureAt } from '../src/sim/rider';
import { REST } from '../src/sim/types';
import { add, ART, DEG, rot } from '../src/sim/units';
import { course, pilot, PLANS, play, VEHICLES } from './helpers';

const vehicles = Object.keys(VEHICLES) as (keyof typeof VEHICLES)[];
const seconds = (n: number) => Math.round(n * 120);
const flat = course(['flat', 300], ['finish']);

describe.each(vehicles)('on the %s', (vehicle) => {
  it('every riding posture is within reach of the bars and pedals', () => {
    const spec = VEHICLES[vehicle];
    for (const plan of Object.values(PLANS)) for (const lean of [-1, -0.5, 0, 0.5, 1]) for (let crank = 0; crank < 6.3; crank += 0.2) {
      const p = postureAt(spec.posture, lean), shoulder = add(p.hip, rot(plan.shoulder, (90 - p.lean) * DEG));
      if (spec.grip) expect(reachFor(shoulder, spec.grip, plan.uarm, plan.farm, -1).reach, `arms, lean ${lean}`).toBeLessThan(0.99);
      for (const f of footholds({ spec, crank })) expect(reachFor(p.hip, f, plan.thigh, plan.shin, 1).reach, `legs, lean ${lean}, crank ${crank.toFixed(1)}`).toBeLessThan(0.99);
    }
  });
  it('stands still when nothing is pressed', () => {
    const g = play(flat, 'casual', vehicle), x = g.focus.x;
    for (let i = 0; i < seconds(4); i++) g.step(REST);
    expect(g.rider.riding).toBe(true); expect(Math.abs(g.focus.x - x)).toBeLessThan(0.15);
  });
  it('pulls away flat out without falling off', () => {
    const g = play(flat, 'casual', vehicle);
    for (let i = 0; i < seconds(6); i++) g.step({ ...REST, throttle: 1 });
    expect(g.rider.riding).toBe(true); expect(g.vehicle.speed).toBeGreaterThan(9);
  });
  it('can be pitched both ways in the air', () => {
    const spin = (lean: number) => { const g = play(course(['flat', 10], ['pit', 60, 40]), 'casual', vehicle); while (g.focus.x < 12) g.step({ ...REST, throttle: 1 }); const a = g.vehicle.chassis.getAngle(); for (let i = 0; i < seconds(0.6); i++) g.step({ ...REST, lean }); return g.vehicle.chassis.getAngle() - a; };
    expect(spin(-1) - spin(1)).toBeGreaterThan(20 * DEG);
  });
  it('hitting a wall throws the rider off, still moving, in one piece', () => {
    const g = play(course(['flat', 40], ['steps', 1, 30, 3]), 'casual', vehicle);
    while (g.rider.riding && g.time < 12) g.step({ ...REST, throttle: 1 });
    expect(g.rider.riding).toBe(false);
    let gap = 0;
    for (let i = 0; i < seconds(4); i++) { g.step(REST); for (const j of g.rider.joints) { const a = j.getAnchorA(), b = j.getAnchorB(); gap = Math.max(gap, Math.hypot(a.x - b.x, a.y - b.y)); } }
    expect(gap).toBeLessThan(0.12);
    for (const l of LIMBS) { expect(g.rider.body[l].getPosition().y).toBeGreaterThan(-0.5); expect(g.rider.body[l].getLinearVelocity().length()).toBeLessThan(1); }
  });
  it('jumping off keeps the total momentum', () => {
    const g = play(flat, 'casual', vehicle);
    for (let i = 0; i < seconds(3); i++) g.step({ ...REST, throttle: 1 });
    const total = () => { let p = 0; for (let b = g.world.getBodyList(); b; b = b.getNext()) p += b.getMass() * b.getLinearVelocity().x; return p; }, before = total();
    g.crash('jumped');
    expect(total()).toBeCloseTo(before, 6); expect(g.crashes).toBe(1);
  });
  it.each([['Quarry Run', quarry], ['Scrapyard', scrapyard]])('%s can be finished', (_n, level) => {
    // A simple scripted rider has to make it at some sensible speed, with a few tries at each checkpoint.
    const done = [7, 9, 11, 6].some((speed) => { const g = play(level as unknown as LevelSpec, 'racer', vehicle); for (let i = 0; i < seconds(80) && !g.finished && g.crashes < 6; i++) { g.step(pilot(g, speed + g.crashes * 0.7)); if (!g.rider.riding) g.respawn(); } return g.finished; });
    expect(done).toBe(true);
  });
});

describe.each(vehicles.filter((v) => VEHICLES[v].hop))('hopping on the %s', (vehicle) => {
  const lowest = (g: ReturnType<typeof play>) => Math.min(...g.vehicle.wheels.map((w) => w.body.getPosition().y - w.spec.radius / ART));
  it('clears a kerb and lands with the rider still on', () => {
    const g = play(flat, 'casual', vehicle); let high = 0;
    for (let i = 0; i < seconds(4); i++) { g.step({ ...REST, throttle: i < seconds(1.5) ? 1 : 0, hop: i > seconds(1.7) && i < seconds(2) }); high = Math.max(high, lowest(g)); }
    expect(high).toBeGreaterThan(0.17); expect(high).toBeLessThan(0.6); expect(g.rider.riding).toBe(true);
  });
  it('does nothing in mid-air: the push comes from the ground', () => {
    const height = (hop: boolean) => { const g = play(course(['flat', 10], ['pit', 60, 40]), 'casual', vehicle); while (g.focus.x < 12) g.step({ ...REST, throttle: 1 }); for (let i = 0; i < seconds(0.7); i++) g.step({ ...REST, hop: hop && i < seconds(0.3) }); let y = 0, m = 0; for (let b = g.world.getBodyList(); b; b = b.getNext()) { y += b.getMass() * b.getWorldCenter().y; m += b.getMass(); } return y / m; };
    expect(height(true)).toBeCloseTo(height(false), 1);
  });
});
it.each(vehicles.filter((v) => VEHICLES[v].legs))('standing on the %s, the knees soak up a 3 m drop', (vehicle) => {
  const g = play(flat, 'casual', vehicle), hip = () => g.vehicle.chassis.getLocalPoint(g.rider.body.torso.getPosition()).y;
  for (let i = 0; i < seconds(2); i++) g.step(REST);
  const standing = hip(); let low = standing, pull = 0;
  for (let b = g.world.getBodyList(); b; b = b.getNext()) if (b.isDynamic()) { const p = b.getPosition(); b.setTransform({ x: p.x, y: p.y + 3 }, b.getAngle()); b.setAwake(true); }
  for (let i = 0; i < seconds(3); i++) { g.step(REST); low = Math.min(low, hip()); pull = Math.max(pull, g.rider.strain.seat); }
  expect(g.rider.riding).toBe(true); expect(standing - low).toBeGreaterThan(0.2); expect(pull).toBeLessThan(4500); // stiff legs took 5500 N
  expect(Math.abs(hip() - standing)).toBeLessThan(0.03);
});
it.each(['skateboard', 'kickscooter'] as const)('the %s is only pushed while the foot is on the ground', (vehicle) => {
  const g = play(flat, 'casual', vehicle); let pushes = 0;
  for (let i = 0; i < seconds(3); i++) { g.step({ ...REST, throttle: 1 }); if (g.vehicle.push > 0) { pushes++; expect(g.vehicle.stroke).toBeLessThan(0.51); } }
  expect(pushes).toBeGreaterThan(60);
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
