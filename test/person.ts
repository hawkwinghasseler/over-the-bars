import { type Controls, REST } from '../src/sim/types';
import type { Game } from '../src/sim/game';
import { clamp } from '../src/sim/units';

/**
 * Someone at a keyboard: sees things `delay` seconds late, misjudges them a little, and presses whole keys for at least a tenth of a second.
 * The scripted `pilot` reacts at once and by exact amounts, so it says nothing about whether a person could do it.
 */
export function person(seed: number, target: number, delay = 0.22) {
  let n = seed * 7919 + 1, wait = 0, keys: Controls = REST; const seen: { off: number; rate: number; v: number; air: boolean; vy: number }[] = [];
  const chance = () => ((n = (n * 16807) % 2147483647) / 2147483647) * 2 - 1; for (let i = 0; i < 5; i++) chance();
  return (g: Game): Controls => {
    const l = g.vehicle.load(), w = g.vehicle.wheels[0], o = w.body.getPosition(), pogo = !!g.vehicle.spec.engine.pogo;
    seen.push({ off: Math.atan2(l.x - o.x, l.y - o.y), rate: l.spin * -1, v: l.vx, air: !g.vehicle.onGround(w), vy: l.vy });
    if (seen.length > delay * 120) seen.shift(); if ((wait -= 1 / 120) > 0) return keys; wait = 0.1;
    const s = seen[0], off = s.off + s.rate * delay + chance() * 0.03;
    if (pogo) { const want = clamp((target - s.v) * 0.07, -0.12, 0.12) - s.v * 0.05, e = off - want; return (keys = { ...REST, lean: Math.abs(e) < 0.06 ? 0 : -Math.sign(e), stance: s.air && s.vy < 0.5 ? -1 : 0 }); }
    const want = clamp((target - s.v) * 0.04, -0.08, 0.08), e = off - want;
    return (keys = { ...REST, throttle: s.v < target && e > -0.12 ? 1 : 0, brake: e < -0.2 ? 1 : 0, lean: Math.abs(e) < 0.04 ? 0 : -Math.sign(e) });
  };
}
