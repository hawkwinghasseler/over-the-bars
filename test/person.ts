import { type Controls, REST } from '../src/sim/types';
import type { Game } from '../src/sim/game';
import type { Meant } from './helpers';
import { clamp } from '../src/sim/units';

/**
 * Someone at a keyboard: sees things `delay` seconds late, misjudges them a little, and presses whole keys for at least a tenth of a second.
 * The scripted `pilot` reacts at once and by exact amounts, so it says nothing about whether a person could do it.
 */
export function person(seed: number, aim: number | ((g: Game) => number), delay = 0.22) {
  let n = seed * 7919 + 1, wait = 0, keys: Controls = REST; const seen: { off: number; rate: number; v: number; air: boolean; vy: number }[] = [];
  const chance = () => ((n = (n * 16807) % 2147483647) / 2147483647) * 2 - 1; for (let i = 0; i < 5; i++) chance();
  return (g: Game): Controls => {
    const target = typeof aim === 'number' ? aim : aim(g), l = g.vehicle.load(), w = g.vehicle.wheels[0], o = w.body.getPosition(), pogo = !!g.vehicle.spec.engine.pogo;
    seen.push({ off: Math.atan2(l.x - o.x, l.y - o.y), rate: l.spin * -1, v: l.vx, air: !g.vehicle.onGround(w), vy: l.vy });
    if (seen.length > delay * 120) seen.shift(); if ((wait -= 1 / 120) > 0) return keys; wait = 0.1;
    const s = seen[0], off = s.off + s.rate * delay + chance() * 0.03;
    if (pogo) { const want = clamp((target - s.v) * 0.07, -0.12, 0.12) - s.v * 0.05, e = off - want; return (keys = { ...REST, lean: Math.abs(e) < 0.06 ? 0 : -Math.sign(e), stance: s.air && s.vy < 0.5 ? -1 : 0 }); }
    const want = clamp((target - s.v) * 0.04, -0.08, 0.08), e = off - want;
    return (keys = { ...REST, throttle: s.v < target && e > -0.12 ? 1 : 0, brake: e < -0.2 ? 1 : 0, lean: Math.abs(e) < 0.04 ? 0 : -Math.sign(e) });
  };
}

/**
 * The same person on anything else. Decides what `plan` would, with whole keys: a small correction is a tap of at least a twelfth of a second, a big one a long press.
 * Corrections come `delay` seconds late, give or take a third. Crouching and springing do not, since the obstacle was in sight all along, but they are off by up to a twentieth of a second.
 */
export function clumsy(seed: number, plan: (g: Game) => Controls, delay = 0.12) {
  let n = seed * 7919 + 1; const chance = () => (n = (n * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 5; i++) chance();
  const seen: Controls[] = [], owed = { throttle: 0, brake: 0, lean: 0 }, key = { ...owed }, wait = { ...owed }; let late = delay, slip = 0, hopping = 0, stance = 0, was = 0;
  return (g: Game): Controls => {
    const p: Meant = plan(g), turning = g.vehicle.chassis.getAngularVelocity(); // leaves small wobbles alone, and allows for how far it will have turned by the time the key goes down
    seen.push({ ...p, lean: p.stance < 0 || p.meant ? p.lean : !g.rider.aloft && Math.abs(p.lean) > (!g.vehicle.wheels.some((w) => g.vehicle.onGround(w)) ? 0.15 : g.vehicle.spec.grip ? 0.5 : 0.9) ? clamp(p.lean + turning * 2.5 * late, -1, 1) : 0 }); if (seen.length > 120) seen.shift(); const at = (s: number) => seen[Math.max(0, seen.length - 1 - Math.round(s * 120))];
    if (chance() < 0.02) late = delay * (0.67 + chance() * 0.67);
    const now = at(slip), c = at(late); if (now.stance !== was) { slip = chance() * 0.05; was = now.stance; } hopping = now.stance < 0 ? 0.2 : hopping - 1 / 120; stance = Math.abs(now.stance) > 0.25 ? Math.sign(now.stance) : 0;
    for (const k of ['throttle', 'brake', 'lean'] as const) {
      const want = (k === 'lean' && hopping > 0) || (k === 'throttle' && g.vehicle.spec.engine.kick) ? now[k] : c[k]; owed[k] = clamp(owed[k] + (want - key[k]) / 120, -0.1, 0.1);
      if ((wait[k] -= 1 / 120) > 0) continue; const to = Math.abs(want) > 0.9 ? Math.sign(want) : Math.abs(owed[k]) > 0.04 && owed[k] * want >= 0 ? Math.sign(owed[k]) : 0;
      if (to !== key[k]) { key[k] = to; wait[k] = 1 / 12; }
    }
    if (g.vehicle.spec.engine.thrust && !g.vehicle.ready) return { ...REST, throttle: 1 }; // starts the blower
    return { ...REST, ...key, throttle: Math.max(0, key.throttle), brake: Math.max(0, key.brake), stance };
  };
}
