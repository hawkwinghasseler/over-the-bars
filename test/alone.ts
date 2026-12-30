import { expect, it } from 'vitest';
import { REST } from '../src/sim/types';
import { COURSES, ends, stretch, VEHICLES } from './helpers';

const vehicles = Object.keys(VEHICLES) as (keyof typeof VEHICLES)[], PARTS = 4;
/** One quarter of the courses, for every vehicle: `alone1.test.ts` to `alone4.test.ts` run at the same time. */
export function alone(part: number) {
  it.each(vehicles.flatMap((v) => Object.keys(COURSES).filter((_, i) => i % PARTS === part).map((name) => [v, name] as const)))('the %s does not get down the %s by itself', (vehicle, name) => { // rolling along untouched, or holding power, is not enough
    const level = COURSES[name], all = ends(level);
    const made = vehicles.find((v) => VEHICLES[v].course === name || VEHICLES[v].harder === name); // a course made for a pogo stick may be easy on a motorbike
    for (const throttle of made && made !== vehicle ? [0] : [0, 1]) expect(all.some((_, i) => stretch(level, vehicle, i, (g) => ({ ...REST, throttle, lean: g.time < 0.02 ? 0.01 : 0 }), 30) === null)).toBe(true);
  });
}
