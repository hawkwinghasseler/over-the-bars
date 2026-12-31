// npx vite-node test/solve.ts COURSE VEHICLE [STRETCH] [SECONDS] [SEED] : finds key presses that take a vehicle through a built course, by trying, keeping what gets furthest along its `line`, and changing it a little.
// Writes the best to test/ways/COURSE.json when it gets there; test/built.test.ts plays them back. A key press is held for at least a tenth of a second, as by a person.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { COURSES, play, playback, type Press, seconds, VEHICLES } from './helpers';
const [name, vehicle, only, limit = '60', first = '1'] = process.argv.slice(2), level = COURSES[name], line = level.line!, marks = level.build!.filter((p) => p[0] === 'mark');
let n = Number(first) * 7919 + 1; const chance = () => (n = (n * 16807) % 2147483647) / 2147483647, pick = <T>(a: readonly T[]) => a[Math.floor(chance() * a.length)]; for (let i = 0; i < 9; i++) chance();
const along = [0]; for (let i = 1; i < line.length; i++) along.push(along[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
/** The furthest place on the line near p, looking only a little way on from where it was: the way passes over itself. */
const follow = (p: { x: number; y: number }, s: number) => {
  let best = s, near = 2.6;
  for (let i = 1; i < line.length; i++) { if (along[i] < s - 0.5 || along[i - 1] > s + 4) continue; const [ax, ay] = line[i - 1], [bx, by] = line[i], len = along[i] - along[i - 1], t = Math.max(0, Math.min(1, ((p.x - ax) * (bx - ax) + (p.y - 0.7 - ay) * (by - ay)) / (len * len))), d = Math.hypot(ax + (bx - ax) * t - p.x, ay + (by - ay) * t - p.y + 0.7), at = along[i - 1] + t * len; if (at <= s + 4 && d < near) { near = d; best = Math.max(s, at); } }
  return best;
};
const press = (): Press => [pick([1, 1, 0, -1, -1]), pick([-1, 0, 0, 1]), pick([0, 0, 0, -1]), 0.1 + chance() ** 2 * 1.4];
const kept = play(level, '', vehicle as keyof typeof VEHICLES);
function run(way: Press[], from: number, start: number, path?: number[][]) {
  const g = path ? play(level, '', vehicle as keyof typeof VEHICLES) : kept; g.checkpoint = from; g.finished = false; g.time = 0; g.respawn(); let s = start, best = s, when = 0, used = 0, won = 0, turned = 0; const level0 = g.vehicle.chassis.getAngle();
  playback(g, way, (i, k) => {
    used = k + 1; if (path && i % 6 === 0) path.push([+g.focus.x.toFixed(2), +g.focus.y.toFixed(2)]); if (g.finished || g.checkpoint > from) { won = i; return true; }
    if (i % 4 === 0) { turned = Math.max(turned, Math.abs(g.vehicle.chassis.getAngle() - level0)); s = follow(g.focus, s); if (s > best) { best = s; when = i / 120; } } return i > seconds(16);
  });
  return won ? { score: 1000 - won / 120, done: true, used, turned } : { score: best - start - when * 0.05 - (g.rider.riding ? 0 : 0.7), done: false, used, turned };
}
const change = (way: Press[]) => {
  const w = way.map((p) => [...p] as Press), many = 1 + Math.floor(chance() * 3);
  for (let m = 0; m < many; m++) { const i = Math.max(0, w.length - 1 - Math.floor(chance() ** 1.6 * w.length)), c = chance(); if (c < 0.4) w[i][3] = Math.max(0.1, w[i][3] * (0.6 + chance() * 0.9)); else if (c < 0.55) w[i][1] = pick([-1, 0, 1]); else if (c < 0.65) w[i][0] = pick([-1, 0, 1]); else if (c < 0.7) w[i][2] = pick([-1, 0]); else if (c < 0.85) w.splice(i, 0, press()); else if (c < 0.92 && w.length > 1) w.splice(i, 1); else w.splice(i, w.length - i, ...Array.from({ length: 4 }, press)); }
  return w.map(([a, b, c, d]) => [a, b, c, Math.round(d * 120) / 120] as Press);
};
for (let from = 0; from < marks.length - 1; from++) {
  if (only && only !== '0' && Number(only) !== from + 1) continue;
  const p = marks[from] as ['mark', number, number]; let start = 0, near = Infinity; line.forEach(([x, y], i) => { const d = Math.hypot(x - p[1], y - p[2]); if (d < near) { near = d; start = along[i]; } });
  const t0 = Date.now(); let pool = Array.from({ length: 30 }, () => { const way = Array.from({ length: 6 }, press); return { way, ...run(way, from, start) }; }), tries = 30, done = 0;
  while (Date.now() - t0 < Number(limit) * 1000 && (!pool[0].done || Date.now() - done < 3000)) {
    const a = pool[Math.floor(chance() ** 2 * pool.length)], way = change(a.way.slice(0, a.used)); while (way.length < a.used + 3) way.push(press()); const r = run(way, from, start); tries++;
    if (!pool.some((q) => Math.abs(q.score - r.score) < 1e-6)) { pool.push({ way, ...r }); pool.sort((x, y) => y.score - x.score); pool = pool.slice(0, 40); } if (pool[0].done && !done) done = Date.now();
  }
  const best = pool[0], way = best.way.slice(0, best.used), path: number[][] = [], sure = run(way, from, start, path).done; const end = path[path.length - 1];
  // How much it asks of a person: the same presses, each up to 40 ms early or late.
  let ok = 0; if (sure) for (let i = 0; i < 60; i++) if (run(way.map(([a, b, c, d]) => [a, b, c, Math.max(0.05, d + (chance() - 0.5) * 0.08)]), from, start).done) ok++;
  console.log(`${name} ${from + 1}: ${sure ? `through in ${(1000 - best.score).toFixed(1)} s, ${way.length} presses, ${Math.round((ok / 60) * 100)}% with shaky timing, turned ${((best.turned * 180) / Math.PI).toFixed(0)} degrees` : `stuck after ${best.score.toFixed(1)} m of line, at ${end}`} (${tries} tries, seed ${first})`);
  const to = process.env.WAYS ?? 'test/ways'; mkdirSync(to, { recursive: true }); const file = `${to}/${name}-${from + 1}.json`, had = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : null;
  if (!had || !had.done || (sure && ok > had.ok)) writeFileSync(file, JSON.stringify({ done: sure, ok, way: way.map((q) => [q[0], q[1], q[2], +q[3].toFixed(4)]), path }));
}
