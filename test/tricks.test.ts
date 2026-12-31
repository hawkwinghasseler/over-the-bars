import { describe, expect, it } from 'vitest';
import { Game } from '../src/sim/game';
import type { Piece } from '../src/sim/level';
import { type Controls, crewOf, REST } from '../src/sim/types';
import { DEG } from '../src/sim/units';
import { course, flat, hold, launch, pilot, PLANS, play, RIDERS, seconds, VEHICLES } from './helpers';

type Id = keyof typeof VEHICLES;
const vehicles = Object.keys(VEHICLES) as Id[], BOARDS = ['skateboard', 'longboard'] as const;
const until = (g: Game, drive: (g: Game) => Controls, limit = 60, stop = (_: Game) => false) => { while (g.rider.riding && !g.finished && g.time < limit && !stop(g)) g.step(drive(g)); return g; };

describe('reverse', () => {
  const back = vehicles.filter((v) => VEHICLES[v].engine.reverse);
  it('is on everything with a motor of its own and pedals that can take it', () => expect(back.sort()).toEqual(['bicycle', 'escooter', 'motorbike', 'tandem']));
  it.each(back)('holding the brake at a standstill backs the %s up', (vehicle) => {
    const g = play(flat, '', vehicle); launch(g, 0, 60); hold(g, 1, {}); const x = g.focus.x; hold(g, 4, { brake: 1 });
    expect(g.rider.riding).toBe(true); expect(x - g.focus.x).toBeGreaterThan(4); expect(-g.vehicle.speed).toBeLessThan(VEHICLES[vehicle].engine.reverse! * 1.15);
  });
  it.each(back)('braking the %s from speed stops it first', (vehicle) => {
    const g = play(flat, '', vehicle); until(g, (q) => pilot(q, 5), 10, (q) => q.vehicle.speed > 4.5); while (g.rider.riding && g.vehicle.speed > 0.3 && g.time < 20) g.step({ ...REST, brake: 0.4 });
    const x = g.focus.x; hold(g, 0.2, { brake: 0.4 }); expect(g.rider.riding).toBe(true); expect(g.focus.x).toBeGreaterThan(x - 0.05);
  });
  it.each(['penny', 'kickscooter', 'chair', 'tub', 'soapbox'] as const)('the %s has none', (vehicle) => { const g = play(flat, '', vehicle); hold(g, 1, {}); const x = g.focus.x; hold(g, 3, { brake: 1 }); expect(Math.abs(g.focus.x - x)).toBeLessThan(0.3); });
});
it.each(vehicles.filter((v) => v !== 'pogo'))('in the air the %s spins up about half as fast again as its lean alone would', (vehicle) => {
  const spin = (airLean: number) => { const spec = { ...VEHICLES[vehicle], airLean }, g = new Game(course(['flat', 10], ['pit', 60, 40]), crewOf(spec).map((id) => ({ spec: RIDERS[id as keyof typeof RIDERS], plan: PLANS[id as keyof typeof PLANS] })), spec); launch(g); hold(g, 0.1, {}); const w = g.vehicle.chassis.getAngularVelocity(); hold(g, 0.3, { lean: -1 }); return g.vehicle.chassis.getAngularVelocity() - w; };
  expect(VEHICLES[vehicle].airLean).toBe(1.5); expect(spin(1.5) / spin(1)).toBeGreaterThan(1.25);
});

describe.each(BOARDS)('turning round on the %s', (vehicle) => {
  const turned = () => { const g = play(flat, '', vehicle); launch(g, 0, 60); hold(g, 1, {}); hold(g, 0.5, { brake: 1 }); return g; };
  it('holding the brake at a standstill faces the rider the other way, once', () => { const g = turned(); expect(g.vehicle.way).toBe(-1); expect(g.rider.way).toBe(-1); hold(g, 2, { brake: 1 }); expect(g.vehicle.way).toBe(-1); hold(g, 0.2, {}); hold(g, 0.5, { brake: 1 }); expect(g.vehicle.way).toBe(1); expect(g.rider.riding).toBe(true); });
  it('rides as well to the left as to the right', () => {
    const go = (g: Game) => { const x = g.focus.x; hold(g, 4, { throttle: 1 }); expect(g.rider.riding).toBe(true); return g.focus.x - x; }, r = play(flat, '', vehicle); launch(r, 0, 60); hold(r, 1, {});
    const right = go(r), left = go(turned()); expect(right).toBeGreaterThan(3); expect(-left / right).toBeGreaterThan(0.85); expect(-left / right).toBeLessThan(1.15);
  });
});

describe('on the tail of the skateboard', () => {
  const stalled = (n = 3) => { const g = play(flat, '', 'skateboard'); hold(g, 1, {}); hold(g, n, { lean: -1 }); return g; };
  it('leaning back at a standstill balances there', () => { const g = stalled(6); expect(g.rider.riding).toBe(true); expect(g.vehicle.perched).toBe(1); expect(g.vehicle.chassis.getAngle()).toBeGreaterThan(30 * DEG); });
  it('leaning forward sets the wheels down again', () => { const g = stalled(); hold(g, 0.3, { lean: 1 }); hold(g, 1.5, {}); expect(g.rider.riding).toBe(true); expect(Math.abs(g.vehicle.chassis.getAngle())).toBeLessThan(5 * DEG); });
  it.each([[2.4, -1.4], [5, -2.4]])('and tilting forward from there drops into a ramp (%d, %d) that rolling over throws you down', (length, drop) => {
    const ramp = () => play(course(['flat', 12], ['quarter', length, drop], ['flat', 25], ['finish']), '', 'skateboard');
    expect(until(ramp(), (g) => pilot(g, 7)).finished).toBe(true); expect(until(ramp(), (g) => ({ ...REST, throttle: g.vehicle.speed < 1.5 && g.vehicle.stroke < 0.5 ? 1 : 0 })).finished).toBe(false);
  });
});

describe('railings', () => {
  it.each(BOARDS)('the board rolls under a low one and the rider has to jump it (%s)', (vehicle) => {
    const fence = () => play(course(['flat', 24], ['rail', 0.6, 0.4, 0], ['flat', 16], ['finish']), '', vehicle); let alone = false, up = 0;
    expect(until(fence(), (g) => { alone ||= g.rider.aloft; up = Math.max(up, g.vehicle.wheels[0].body.getPosition().y); return pilot(g, 6); }).finished).toBe(true); expect(alone).toBe(true); expect(up).toBeLessThan(0.2);
    expect(until(fence(), (g) => ({ ...REST, throttle: g.vehicle.speed < 5 && g.vehicle.stroke < 0.5 ? 1 : 0 }), 20).finished).toBe(false);
  });
  it.each([...BOARDS, 'kickscooter'] as const)('the %s slides down one on a slope', (vehicle) => {
    const g = play(course(['flat', 30], ['rail', 7, 0.28, -1.5], ['flat', 0.6], ['grade', 6.4, -1.4], ['flat', 20], ['finish']), '', vehicle), rail = g.level.props[0]; let on = 0, x = 0;
    until(g, (q) => { const p = q.vehicle.chassis.getPosition(), over = p.y - rail.home.y - (p.x - rail.home.x) * Math.tan(rail.home.a); if (Math.abs(p.x - rail.home.x) < 3.4 && over > 0 && over < 0.25) on += Math.max(0, p.x - x); x = p.x; return pilot(q, 6); });
    expect(g.finished).toBe(true); expect(on).toBeGreaterThan(3);
  });
});

describe('what sends you back', () => {
  const gate: Piece[] = [['flat', 12], ['plate', 2], ['grade', 7, 0.8], ['plate', 1], ['grade', 2.4, 0.27], ['gate', 1.9], ['flat', 14], ['finish']];
  const hatch: Piece[] = [['flat', 8], ['route', 0, 0, [['flat', 4.5], ['hatch', 7, 2.84]]], ['route', 11.5, 0, [['flat', 2.6], ['plate'], ['flat', 1], ['quarter', 5, 1.6], ['stop', 1.6], ['flat', 0.4]]], ['grade', 0.1, -2.4], ['grade', 0.9, 0], ['plate', 'up'], ['grade', 3.5, -0.45], ['grade', 18, -0.6], ['flat', 14], ['finish']];
  it.each(['motorbike', 'skateboard', 'penny', 'trolley', 'chair'] as const)('a gate wants its two plates in order, on the %s', (vehicle) => {
    const g = play(course(...gate), '', vehicle), [low, high, bar] = ['plate', 'plate', 'gate'].map((_, i) => g.level.props[i]); let first = false;
    until(g, (q) => { if (high.open && !low.open) { first = true; expect(bar.open).toBeFalsy(); } if (!high.open) expect(low.open).toBeFalsy(); return pilot(q, 4); }, 90); expect(first).toBe(true); expect(bar.open).toBe(true); expect(g.finished).toBe(true);
    g.respawn(); expect([low, high, bar].some((p) => p.open)).toBe(false); expect(bar.body.isActive()).toBe(true);
  });
  it.each(['motorbike', 'tandem', 'tub'] as const)('a hatch lets the %s down backwards and out underneath, and is back for the next try', (vehicle) => {
    const g = play(course(...(vehicle === 'tub' ? [['flat', 4], ['grade', 14, -3], ...hatch.slice(1)] as Piece[] : hatch)), '', vehicle), trap = g.level.props.find((p) => p.kind === 'hatch')!, x = trap.body.getPosition().x; let far = 0, back = 0;
    until(g, (q) => { far = Math.max(far, q.focus.x); if (trap.open) back = Math.max(back, far - q.focus.x); return pilot(q, 5); }, 90); expect(g.finished).toBe(true); expect(back).toBeGreaterThan(5);
    g.respawn(); expect(trap.open).toBe(false); expect(trap.body.getAngle()).toBe(0); expect(trap.body.getPosition().x).toBeCloseTo(x, 5);
  });
});

it.each(Object.keys(VEHICLES).filter((v) => VEHICLES[v as keyof typeof VEHICLES].feet.kind !== 'deck') as (keyof typeof VEHICLES)[])('legs on pedals or pegs cannot catch on a ramp and throw the %s into the air, but land like the rest after a spill', (vehicle) => {
  const g = play(course(['flat', 60], ['finish']), '', vehicle), masks = () => g.riders.flatMap((r) => (['thigh_n', 'shin_n', 'thigh_f', 'shin_f'] as const).map((l) => r.body[l].getFixtureList()!.getFilterMaskBits()));
  expect(masks().every((m) => m === 0)).toBe(true); g.crash('jumped'); expect(masks().every((m) => m > 0)).toBe(true);
});
describe('the kids in the trolley hardly hold on', () => {
  /** Off a kicker of this height at this speed, hands off: how often each came loose and got back, and how it ended. */
  const fly = (high: number, speed: number) => {
    const g = play(course(['flat', 14], ['kicker', 4, high], ['flat', 90]), '', 'trolley'), was = [false, false], loose = [0, 0], back = [0, 0]; launch(g, speed, 8);
    for (let i = 0; i < seconds(6) && g.rider.riding; i++) { g.step(REST); g.riders.forEach((r, k) => { if (r.tossed && !was[k]) loose[k]++; if (!r.tossed && was[k] && r.riding) back[k]++; was[k] = r.tossed; }); }
    return { g, loose, back };
  };
  it.each([[0.3, 7], [0.6, 7], [0.9, 7], [1.2, 7]])('a jump (%d m, %d m/s) shakes someone loose, who lands back in it and returns to their place', (high, speed) => {
    const { g, loose, back } = fly(high, speed); expect(Math.max(...loose)).toBeGreaterThan(0); expect(back).toEqual(loose); expect(g.rider.riding).toBe(true);
    const still = play(flat, '', 'trolley'); hold(still, 3, {}); // where they sit when nothing has happened
    g.riders.forEach((r, k) => { const at = (h: typeof g, q: typeof r) => h.vehicle.chassis.getLocalPoint(q.body.torso.getPosition()), a = at(g, r), b = at(still, still.riders[k]); expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeLessThan(0.05); });
  });
  it('a wilder one throws them right out', () => { expect(fly(1.5, 9).g.cause).toBe('lost'); });
  it('one who lands outside is lost, and ends the ride', () => {
    const g = play(flat, '', 'trolley'); hold(g, 1, {}); const r = g.riders[1]; for (const b of Object.values(r.body)) b.setLinearVelocity({ x: -8, y: 8 }); // pulled out by the scruff
    hold(g, 3, {}); expect(g.cause).toBe('lost'); expect(g.riders.every((q) => !q.riding)).toBe(true);
  });
  it('they stay put on level ground', () => { const g = play(flat, '', 'trolley'); for (let i = 0; i < seconds(8); i++) { g.step(REST); expect(g.riders.some((r) => r.tossed)).toBe(false); } });
});
