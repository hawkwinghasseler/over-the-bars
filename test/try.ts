// npx vite-node test/try.ts [COURSE or VEHICLE,...] : each vehicle on the course made for it. For each stretch: the steady speeds that work for the scripted rider, with the seconds taken and how often someone late and clumsy makes it (test/person.ts),
// where it ended otherwise, the raised roads used, and whether it can be passed untouched (ROLLS) or by holding power (HELD).
import type { LevelSpec } from '../src/sim/level';
import { REST } from '../src/sim/types';
import { clumsy, person } from './person';
import { pace, pilot, SPEEDS, stretch, VEHICLES } from './helpers';
const levels = import.meta.glob<LevelSpec>('../src/data/levels/*.json', { eager: true, import: 'default' }), names = process.argv[2]?.split(',');
for (const v of Object.keys(VEHICLES) as (keyof typeof VEHICLES)[]) {
  const spec = VEHICLES[v]; if (!spec.course || (names && !names.includes(spec.course) && !names.includes(v))) continue;
  const level = levels[`../src/data/levels/${spec.course}.json`], one = spec.engine.pogo ? 1.2 : spec.engine.unicycle ? 3 : 0; console.log(`\n${v} on ${spec.course}`);
  level.pieces.filter((p) => p[0] === 'checkpoint' || p[0] === 'finish').forEach((_, i) => {
    const high = new Set<number>(), far: string[] = [], won: string[] = [];
    for (const s of spec.engine.pogo ? [1] : [...SPEEDS].sort((a, b) => a - b)) {
      let x = 0, cause = ''; const t = stretch(level, v, i, (g) => { x = g.focus.x; cause = g.cause ?? ''; return pilot(g, s); }, 70, high);
      if (t === null) far.push(`${s}:${x.toFixed(0)}${cause}`);
      let n = 0; if (t !== null || one) for (let seed = 1; seed <= 6; seed++) if (stretch(level, v, i, one ? person(seed, spec.engine.pogo ? (g) => pace(g, one) : one) : clumsy(seed, (g) => pilot(g, s)), 70) !== null) n++;
      if (t !== null) won.push(`${s}(${t.toFixed(0)}s ${n}/6)`); else if (n) won.push(`${s}(person only ${n}/6)`);
      if (one && s >= 5) break;
    }
    const lazy = [0, 1].map((throttle) => stretch(level, v, i, (g) => ({ ...REST, throttle, lean: g.time < 0.02 ? 0.01 : 0 }), 40) !== null);
    console.log(` ${i + 1}: ${won.join(' ') || 'NONE'} | lost ${far.join(' ')} | high ${[...high]} ${lazy[0] ? 'ROLLS' : ''} ${lazy[1] ? 'HELD' : ''}`);
  });
}
