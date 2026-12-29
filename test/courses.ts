// npx vite-node test/courses.ts [COURSE,...] [VEHICLE,...] : how hard each stretch between checkpoints is.
// <x> nobody got past x metres, "o" touching nothing is enough, "p" holding power is enough, a number is the steady speed the scripted rider needed. Then which raised routes it got through on, counted from the start.
import type { LevelSpec } from '../src/sim/level';
import { REST } from '../src/sim/types';
import { pilot, SPEEDS, stretch, VEHICLES } from './helpers';
const levels = import.meta.glob<LevelSpec>('../src/data/levels/*.json', { eager: true, import: 'default' }), [names, only] = process.argv.slice(2).map((a) => a.split(','));
for (const v of (only ?? Object.keys(VEHICLES)) as (keyof typeof VEHICLES)[]) for (const [file, level] of Object.entries(levels)) {
  const name = file.replace(/.*\/|\.json/g, ''); if (names && names[0] && !names.includes(name)) continue;
  const high = new Set<number>(), row = level.pieces.filter((p) => p[0] === 'checkpoint' || p[0] === 'finish').map((_, i) => {
    const best = { x: 0, cause: '' }; const lazy = stretch(level, v, i, (g) => ({ ...REST, lean: g.time < 0.02 ? 0.01 : 0 })) !== null ? 'o' : stretch(level, v, i, () => ({ ...REST, throttle: 1 })) !== null ? 'p' : '';
    const won = SPEEDS.filter((s) => stretch(level, v, i, (g) => { const { x } = g.focus; if (x > best.x) Object.assign(best, { x, cause: Math.round(x) }); return pilot(g, s); }, 30, high) !== null);
    return `${won[0] ?? `<${best.cause}>`}${lazy}`;
  });
  console.log(v.padEnd(12), name.padEnd(10), row.map((c) => c.padStart(7)).join(''), '  high road', [...high].sort().map((n) => n + 1).join(' ') || 'none');
}
