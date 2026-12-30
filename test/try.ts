// npx vite-node test/try.ts [COURSE or VEHICLE,...] [STRETCH] : each vehicle on the course made for it. For each stretch: the steady speeds that work for the scripted rider, with the seconds taken and how often someone late and clumsy makes it (test/person.ts),
// where it ended otherwise, the raised roads used, and whether it can be passed untouched (ROLLS) or by holding power (HELD).
import type { LevelSpec } from '../src/sim/level';
import type { Game } from '../src/sim/game';
import { type Controls, REST } from '../src/sim/types';
import { clumsy, person } from './person';
import { aim, flipper, pilot, SPEEDS, stretch, stubborn, VEHICLES } from './helpers';
const levels = import.meta.glob<LevelSpec>('../src/data/levels/*.json', { eager: true, import: 'default' }), names = process.argv[2]?.split(','), just = Number(process.argv[3]);
for (const v of Object.keys(VEHICLES) as (keyof typeof VEHICLES)[]) for (const id of [VEHICLES[v].course, VEHICLES[v].harder]) {
  const spec = VEHICLES[v]; if (!id || (names && !names.includes(id) && !names.includes(v))) continue;
  const level = levels[`../src/data/levels/${id}.json`], one = spec.engine.pogo ? 1.2 : spec.engine.unicycle ? 3 : 0; console.log(`\n${v} on ${id}`);
  level.pieces.filter((p) => p[0] === 'checkpoint' || p[0] === 'finish').forEach((_, i) => {
    if (just && just !== i + 1) return;
    const high = new Set<number>(), far: string[] = [], won: string[] = [], fell: Record<number, number> = {};
    for (const s of spec.engine.pogo ? [1] : [...SPEEDS].sort((a, b) => a - b)) {
      let x = 0, cause = ''; const flips = level.pieces.some((p) => p[0] === 'gate' && p[2]), hand = () => { const d = stubborn((g) => pilot(g, s)); return flips ? flipper(d) : d; }, ride = hand(); const t = stretch(level, v, i, (g) => { x = g.focus.x; cause = g.cause ?? ''; return ride(g); }, 70, high);
      if (t === null) far.push(`${s}:${x.toFixed(0)}${cause}`);
      const end = (d: (g: Game) => Controls) => (g: Game) => { x = g.focus.x; return d(g); }; let n = 0; if (t !== null || one) for (let seed = 1; seed <= 6; seed++) if (stretch(level, v, i, end(one ? person(seed, aim(one)) : clumsy(seed, hand())), 70) !== null) n++; else fell[Math.round(x)] = (fell[Math.round(x)] ?? 0) + 1;
      if (t !== null) won.push(`${s}(${t.toFixed(0)}s ${n}/6)`); else if (n) won.push(`${s}(person only ${n}/6)`);
      if (one && s >= 5) break;
    }
    const lazy = [0, 1].map((throttle) => stretch(level, v, i, (g) => ({ ...REST, throttle, lean: g.time < 0.02 ? 0.01 : 0 }), 40) !== null);
    console.log(` ${i + 1}: ${won.join(' ') || 'NONE'} | lost ${far.join(' ')} | late fell ${Object.entries(fell).filter(([, k]) => k > 2).map(([x, k]) => `${x}x${k}`).join(' ')} | high ${[...high]} ${lazy[0] ? 'ROLLS' : ''} ${lazy[1] ? 'HELD' : ''}`);
  });
}
