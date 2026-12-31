import { describe, expect, it } from 'vitest';
import { COURSES, hold, pilot, play, playback, type Press, seconds, VEHICLES } from './helpers';

/** Key presses that get through each stretch of the built courses, found by `npx vite-node test/solve.ts COURSE VEHICLE STRETCH`. Look for new ones after changing a course or the handling. */
const WAYS = Object.fromEntries(Object.entries(import.meta.glob<{ way: Press[] }>('./ways/*.json', { eager: true, import: 'default' })).map(([k, v]) => [k.replace(/.*\/|\.json/g, ''), v.way]));
const built = Object.entries(VEHICLES).flatMap(([v, spec]) => [spec.course!, spec.harder!].filter((id) => COURSES[id].build).map((id) => [id, v as keyof typeof VEHICLES] as const));
/** Plays a stretch back. Returns the game as it ended, how far it went each way and how far it turned over backwards. */
function replay(id: string, vehicle: keyof typeof VEHICLES, n: number) {
  const g = play(COURSES[id], '', vehicle); if (n) { g.checkpoint = n; g.respawn(); } let left = 0, right = 0, x = g.focus.x, turned = 0; const level = g.vehicle.chassis.getAngle();
  playback(g, [...WAYS[`${id}-${n + 1}`], [0, 0, 0, 0.2]], () => { const d = g.focus.x - x; if (d < 0) left -= d; else right += d; x = g.focus.x; turned = Math.max(turned, g.vehicle.chassis.getAngle() - level); return g.finished || g.checkpoint > n; });
  return { g, left, right, turned };
}
describe.each(built)('the built course %s on the %s', (id, vehicle) => {
  const count = COURSES[id].build!.filter((p) => p[0] === 'mark').length - 1, rides = Array.from({ length: count }, (_, i) => i);
  it.each(rides)('stretch %i (from 0) can be ridden', (n) => { const { g } = replay(id, vehicle, n); expect(g.finished || g.checkpoint > n).toBe(true); });
  it('goes left for at least a quarter of the way', () => { const all = rides.map((n) => replay(id, vehicle, n)), sum = (k: 'left' | 'right') => all.reduce((a, r) => a + r[k], 0); expect(sum('left') / (sum('left') + sum('right'))).toBeGreaterThan(0.25); });
  it('starts standing still at every checkpoint', () => { for (const n of rides) { const g = play(COURSES[id], '', vehicle); g.checkpoint = n; g.respawn(); const x = g.focus.x; hold(g, 1.5, {}); expect(g.rider.riding).toBe(true); expect(Math.abs(g.focus.x - x)).toBeLessThan(0.3); } });
  it('checkpoints have to be reached in order', () => { const g = play(COURSES[id], '', vehicle), m = g.level.marks; expect(g.level.reached(0, { x: m[2].x, y: m[2].y + 0.6 })).toBe(null); expect(g.level.reached(0, { x: m[1].x, y: m[1].y + 0.6 })).toBe('checkpoint'); });
});
it.each([0, 8])('Hung Jury, stretch %i (from 0): the curled wall turns the bike right over onto the platform behind', (n) => { expect(replay('jury', 'motorbike', n).turned).toBeGreaterThan(5.2); });
describe('Hung Jury, the ground under the ramps', () => {
  const from = (x: number, y: number) => { const g = play(COURSES.jury, '', 'motorbike'); g.checkpoint = 3; Object.assign(g.level.marks[3], { x, y }); g.respawn(); return g; };
  it.each([2, 4, 6, 8, 10, 12])('is shut off to the right of flag 3 at %i m/s', (speed) => { const g = from(34, 0); let far = 0; for (let i = 0; i < seconds(12) && g.rider.riding; i++) { g.step(pilot(g, speed)); if (g.focus.y < 2) far = Math.max(far, g.focus.x); } expect(far).toBeGreaterThan(47); expect(far).toBeLessThan(56.6); });
  it('lets a jump that fell short back down', () => { const g = from(55, 0.3); let back = 99; for (let i = 0; i < seconds(8) && g.rider.riding; i++) { g.step(pilot(g, -3)); back = Math.min(back, g.focus.x); } expect(back).toBeLessThan(47); });
});
