import { describe, expect, it } from 'vitest';
import { PLACES } from '../src/view/places';
import { aim, COURSES, ends, flipper, pilot, stretch, stubborn, VEHICLES, wholeRide } from './helpers';
import { clumsy, person } from './person';

type Id = keyof typeof VEHICLES;
const vehicles = Object.keys(VEHICLES) as Id[];
/** The steady speed that suits each stretch of the harder course made for each vehicle best, from `npx vite-node test/try.ts`. */
const HARD = {
  bicycle: [8, 5, 5, 3, 7, 13], motorbike: [5, 6, 7, 3, 11, 8, 13], skateboard: [6, 4, 3, 7, 6, 6, 5], longboard: [9, 3, 3, 6, 8, 9, 9], kickscooter: [7, 4, 9, 5, 13, 9],
  escooter: [7, 8, 9, 11], tandem: [13, 7, 11, 13], penny: [4, 5, 9, 11], chair: [9, 7, 8, 8], pogo: [1, 1, 1, 1, 1, 1],
  unicycle: [3, 3, 3, 3, 3, 3, 3], tub: [11, 6, 9, 11], trolley: [6, 7, 6, 9], soapbox: [8, 7, 8, 8],
} as Record<Id, number[]>;
describe.each(vehicles)('the harder course for the %s', (vehicle) => {
  const spec = VEHICLES[vehicle], level = COURSES[spec.harder!], at = HARD[vehicle], usual = spec.engine.pogo ? 1.2 : spec.engine.unicycle ? 3 : 0, flips = level.pieces.some((p) => p[0] === 'gate' && p[2]);
  const hand = (speed: number) => { const d = stubborn((g) => pilot(g, speed)); return flips ? flipper(d) : d; };
  const late = (seed: number, speed: number) => (usual ? person(seed, aim(usual)) : clumsy(seed, hand(speed)));
  it('is its own, has a place drawn for it, and sends its rider back somewhere', () => {
    expect(vehicles.filter((v) => [VEHICLES[v].course, VEHICLES[v].harder].includes(spec.harder))).toEqual([vehicle]); expect(level.place).toBe(COURSES[spec.course!].place); expect(Object.keys(PLACES)).toContain(level.place);
    expect(at.length).toBe(ends(level).length); expect(level.pieces.some((p) => p[0] === 'plate')).toBe(true);
  });
  it.each(at.map((speed, i) => [i + 1, speed]))('stretch %i can be finished', (n, speed) => {
    const done = stretch(level, vehicle, n - 1, hand(speed), 90) !== null || (usual > 0 && Array.from({ length: 12 }, (_, i) => i + 1).some((seed) => stretch(level, vehicle, n - 1, late(seed, speed), 90) !== null)); expect(done).toBe(true); // on the pogo stick, someone late does better than the script
  });
  it('someone reacting late gets from start to finish, trying again from the checkpoints', () => { expect([1, 2, 3].some((seed) => wholeRide(level, vehicle, (i, n) => late(seed * 1000 + n, at[i]), 150) !== null)).toBe(true); });
});
