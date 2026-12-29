import quarry from '../src/data/levels/quarry.json';
import scrapyard from '../src/data/levels/scrapyard.json';
import type { LevelSpec } from '../src/sim/level';
import { course, pilot, play } from './helpers';
for (const v of ['bicycle', 'motorbike'] as const) {
  const g = play(course(['flat', 80]), 'casual', v); let hands = 0, seat = 0;
  for (let i = 0; i < 240; i++) { g.step({ throttle: 0, brake: 1, lean: 0, eject: false }); if (i > 120) { hands = Math.max(hands, g.rider.strain.hands); seat = Math.max(seat, g.rider.strain.seat); } }
  console.log(v, 'still: riding', g.rider.riding, g.cause, 'x', g.focus.x.toFixed(2), 'y', g.focus.y.toFixed(2), 'tilt', g.vehicle.chassis.getAngle().toFixed(3), 'hands', hands | 0, 'seat', seat | 0, 'torso', ((g.rider.body.torso.getAngle() - g.vehicle.chassis.getAngle()) * 57.3).toFixed(1));
  const w = play(course(['flat', 400]), 'casual', v); let top = 0, tilt = 0; const at: string[] = [];
  for (let i = 0; i < 120 * 8; i++) { w.step({ throttle: 1, brake: 0, lean: 0, eject: false }); top = Math.max(top, w.vehicle.speed); tilt = Math.max(tilt, w.vehicle.chassis.getAngle()); if (i % 120 === 119) at.push(w.vehicle.speed.toFixed(1)); }
  console.log(v, 'full throttle speeds', at.join(' '), 'max tilt deg', (tilt * 57.3).toFixed(0), w.cause);
  for (const [n, l] of [['quarry', quarry], ['scrapyard', scrapyard]] as const) for (const s of v === 'bicycle' ? [6, 8, 10] : [7, 9, 12]) {
    const q = play(l as unknown as LevelSpec, 'casual', v), log: string[] = []; let h = 0, st = 0; const t0 = performance.now(); let i = 0;
    for (; i < 120 * 90 && !q.finished; i++) { q.step(pilot(q, s)); h = Math.max(h, q.rider.strain.hands); st = Math.max(st, q.rider.strain.seat); if (!q.rider.riding) { log.push(`${q.cause}@${q.focus.x.toFixed(0)}`); if (log.length > 3) break; q.respawn(); } }
    console.log(v, n, 'target', s, q.finished ? 'FINISHED ' + q.time.toFixed(1) + 's' : 'stopped at ' + q.focus.x.toFixed(0) + ' of ' + q.level.finish.toFixed(0), log.join(' '), 'peak hands', h | 0, 'seat', st | 0, 'ms/step', ((performance.now() - t0) / i).toFixed(3));
  }
}
