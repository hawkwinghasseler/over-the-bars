// npx vite-node test/drop.ts : drops each vehicle from a height and prints how hard the landing is and how far the knees fold.
import { REST } from '../src/sim/types';
import { course, play, VEHICLES } from './helpers';
for (const v of Object.keys(VEHICLES) as (keyof typeof VEHICLES)[]) for (const height of [0.5, 1, 2, 3]) {
  const g = play(course(['flat', 60]), 'casual', v), parts = [g.vehicle.chassis, ...g.vehicle.wheels.map((w) => w.body), ...Object.values(g.rider.body)];
  const hip = () => g.vehicle.chassis.getLocalPoint(g.rider.body.torso.getPosition()).y;
  for (let i = 0; i < 240; i++) g.step(REST);
  const rest = hip(); let low = rest, seat = 0, high = 0, landed = false;
  for (const b of parts) { const p = b.getPosition(); b.setTransform({ x: p.x, y: p.y + height }, b.getAngle()); b.setAwake(true); }
  for (let i = 0; i < 300 && g.rider.riding; i++) { g.step(REST); landed ||= g.vehicle.wheels.some((w) => g.vehicle.onGround(w)) && i > 5; if (landed) { low = Math.min(low, hip()); high = Math.max(high, hip()); seat = Math.max(seat, g.rider.strain.seat); } }
  console.log(v, `${height} m`, g.rider.riding ? 'on ' : `off (${g.cause})`, 'peak', seat | 0, 'N, knees fold', ((rest - low) * 100).toFixed(0), 'cm of', ((hip() || 1) * 100).toFixed(0), 'overshoot', ((high - rest) * 100).toFixed(0), 'tilt', (g.vehicle.chassis.getAngle() * 57).toFixed(0));
}
