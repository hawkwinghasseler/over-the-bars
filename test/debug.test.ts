import { expect, it } from 'vitest';
import { Trail } from '../src/debug';
import { REST } from '../src/sim/types';
import { COURSES, play } from './helpers';

it('the copied position says where the rider is, how they got there and that they came off', () => {
  const g = play(COURSES.jury, '', 'motorbike'), trail = new Trail(), view = { x: 1, y: 2, high: 10.5 }, chosen = { level: 'jury', vehicle: 'motorbike', rider: '' };
  const go = (seconds: number, c = {}) => { for (let i = 0; i < seconds * 60; i++) { const k = { ...REST, ...c }; g.step(k); g.step(k); trail.note(g, k, 1 / 60); } };
  g.checkpoint = 3; g.respawn(); go(1, { throttle: 1 }); const p = g.focus, text = trail.report(g, chosen, view); if (process.env.SHOW) console.log(text);
  expect(text).toContain('course jury (Hung Jury), motorbike'); expect(text).toContain('checkpoint 4 of 11, next at 66.5, 2.8'); expect(text).toContain(`vehicle at ${+p.x.toFixed(2)}, ${+p.y.toFixed(2)}`); expect(text).toContain('power 1');
  g.crash('jumped'); go(60); const after = trail.report(g, chosen, view); expect(after).toContain('-- crashed: jumped'); expect(after).toContain('off: jumped'); expect(after).toContain('power 1');
  g.respawn(); go(30); const later = trail.report(g, chosen, view); expect(later).toContain('riding'); expect(later).not.toContain('crashed:'); expect(later.split('\n').length).toBeLessThan(95);
});
