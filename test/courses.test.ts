import { describe, expect, it } from 'vitest';
import { DECK } from '../src/sim/level';
import { REST } from '../src/sim/types';
import { PLACES } from '../src/view/places';
import { COURSES, ends, pace, pilot, play, RIDERS, SPEEDS, stretch, VEHICLES, wholeRide } from './helpers';
import { clumsy, person } from './person';

type Id = keyof typeof VEHICLES;
const vehicles = Object.keys(VEHICLES) as Id[];
/** The steady speed that gets each vehicle through each stretch of the course made for it. `npx vite-node test/try.ts` prints them all. */
const OWN = {
  bicycle: [11, 7, 7, 8], motorbike: [8, 11, 9, 13, 11], skateboard: [9, 8, 8, 11], longboard: [7, 5, 7, 8], kickscooter: [6, 9, 7, 9], escooter: [6, 6, 9, 6], tandem: [9, 5, 9, 13], penny: [4, 8, 5, 4],
  chair: [8, 4, 6, 8], pogo: [1, 1, 1, 1], unicycle: [3, 3, 3, 3], tub: [5, 11, 6, 9], trolley: [6, 4, 9, 8], soapbox: [9, 8, 8, 8],
} as Record<Id, number[]>;
/** Who gets through each stretch between checkpoints, and at what steady speed. `npx vite-node test/courses.ts` prints the whole table. */
const WAYS: [string, Id, number[]][] = [['quarry', 'motorbike', [7, 7, 9, 7]], ['quarry', 'tandem', [5, 6, 9, 7]], ['quarry', 'bicycle', [5, 9, 9, 8]], ['scrapyard', 'motorbike', [7, 5, 7, 7]], ['scrapyard', 'escooter', [7, 5, 0, 5]], ['downhill', 'soapbox', [5, 7, 7, 7]], ['downhill', 'tub', [5, 7, 7, 7]], ['downhill', 'bicycle', [5, 7, 7, 7]], ['downhill', 'chair', [0, 7, 7, 7]]];
describe.each(WAYS)('the way through the %s on the %s', (name, vehicle, at) => {
  it.each(at.map((speed, i) => [i + 1, speed]).filter(([, speed]) => speed))('stretch %i at %i m/s', (n, speed) => { expect(stretch(COURSES[name], vehicle, n - 1, (g) => pilot(g, speed))).not.toBeNull(); });
});
it.each([['quarry', 'motorbike', 0, 9], ['quarry', 'motorbike', 1, 9], ['scrapyard', 'motorbike', 1, 9], ['scrapyard', 'motorbike', 3, 9], ['downhill', 'motorbike', 0, 9], ['downhill', 'motorbike', 2, 9]] as const)('fast enough, stretch of the %s on the %s: %i can be ridden on the raised road', (name, vehicle, i, speed) => {
  const high = new Set<number>(); for (const v of [speed, 7, 8, 11, 13]) stretch(COURSES[name], vehicle, i, (g) => pilot(g, v), 30, high); expect(high.size).toBeGreaterThan(0);
});
describe.each(vehicles)('the course made for the %s', (vehicle) => {
  const spec = VEHICLES[vehicle], level = COURSES[spec.course!], at = OWN[vehicle], one = spec.engine.pogo || spec.engine.unicycle;
  it('is its own, and has a place drawn for it', () => { expect(level).toBeDefined(); expect(vehicles.filter((v) => [VEHICLES[v].course, VEHICLES[v].harder].includes(spec.course))).toEqual([vehicle]); expect(Object.keys(PLACES)).toContain(level.place); });
  it.each(at.map((speed, i) => [i + 1, speed]))('stretch %i can be finished', (n, speed) => { expect(stretch(level, vehicle, n - 1, (g) => pilot(g, speed), 90)).not.toBeNull(); });
  it('someone reacting late gets from start to finish, trying again from the checkpoints', () => { // far fewer crashes than allowed here; the skateboard is the hardest, at 25 to 40
    expect(ends(level).length).toBe(at.length);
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
it.each(['colander', 'shark'] as const)('%s can drive the soapbox down the hill', (rider) => {
  expect(play(COURSES.downhill, rider, 'soapbox').rider.spec).toBe(RIDERS[rider]);
  for (const i of [0, 1, 2, 3]) expect(SPEEDS.some((v) => stretch(COURSES.downhill, 'soapbox', i, (g) => pilot(g, v), 30, undefined, rider) !== null), `stretch ${i + 1}`).toBe(true);
});
it.each(Object.keys(COURSES).filter((name) => COURSES[name].pieces.some((p) => p[0] === 'route')))('there is room to ride under every raised route of the %s', (name) => {
  const g = play(COURSES[name], '', 'bicycle');
  for (const { top } of g.level.routes) for (const p of top.slice(1)) if (p.x > top[0].x + 3) expect(p.y - DECK - g.level.heightAt(p.x), `at ${p.x.toFixed(0)}`).toBeGreaterThan(1.95);
});
