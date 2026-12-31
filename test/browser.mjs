// node test/browser.mjs : plays the real page in hidden Edge or Chrome and saves screenshots to test/shots.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
const server = await createServer({ server: { port: Number(process.env.PORT ?? 5191), strictPort: true }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), problems = [];
page.on('pageerror', (e) => problems.push(String(e))); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
try {
  await page.goto(`http://localhost:${process.env.PORT ?? 5191}/`); await page.waitForTimeout(1200); await page.screenshot({ path: 'test/shots/menu.png' });
  // Changing vehicle while the game runs must not stop it.
  await page.getByText('Dirt bike', { exact: true }).click(); await page.waitForTimeout(500);
  const ticking = await page.evaluate(async () => { const t = window.play.game.time; await new Promise((r) => setTimeout(r, 300)); return window.play.game.time > t; });
  if (!ticking) problems.push('The game froze after changing vehicle'); await page.screenshot({ path: 'test/shots/menu-dirtbike.png' });
  await page.getByText('Town bike', { exact: true }).click();
  // The keyboard works: hold Shift for a moment and the bike moves off. Ctrl brakes, and Ctrl+S must not reach the browser.
  await page.getByRole('button', { name: 'Ride' }).click(); await page.keyboard.down('ShiftLeft'); await page.waitForTimeout(1500); await page.keyboard.up('ShiftLeft');
  const moved = await page.evaluate(() => window.play.game.focus.x); if (!(moved > 7)) problems.push(`Holding Shift only got to x = ${moved}`);
  await page.evaluate(() => addEventListener('keydown', (e) => { if (e.code === 'KeyS') window.kept = e.defaultPrevented; }));
  await page.keyboard.down('ControlLeft'); await page.keyboard.down('KeyS'); await page.waitForTimeout(1500); const slowed = await page.evaluate(() => [window.play.game.vehicle.speed, window.kept, window.play.input.read()]);
  if (Math.abs(slowed[0]) > 3 || !slowed[1] || slowed[2].brake !== 1 || slowed[2].stance !== -1) problems.push(`Braking and crouching gave ${JSON.stringify(slowed)}`);
  await page.keyboard.up('KeyS'); await page.keyboard.up('ControlLeft');
  // A pretend gamepad: half a trigger is half the throttle, the hints change, and it can work the menu.
  await page.evaluate(() => { const b = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), pad = { connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: b }; window.pad = pad; const silent = { ...pad, timestamp: 1, axes: [0, 0, 0, 0], buttons: b.map(() => ({ pressed: false, value: 0 })) }; pad.timestamp = 2; navigator.getGamepads = () => [silent, pad, null]; window.tap = async (i) => { b[i] = { pressed: true, value: 1 }; await new Promise((r) => setTimeout(r, 80)); b[i] = { pressed: false, value: 0 }; await new Promise((r) => setTimeout(r, 80)); }; });
  const pad = await page.evaluate(async () => { const { pad, tap, play } = window; pad.buttons[7] = { pressed: true, value: 0.5 }; pad.axes[0] = -1; pad.axes[1] = 0.6; await new Promise((r) => setTimeout(r, 100)); const c = play.input.read(), hint = document.getElementById('keys').textContent; pad.buttons[7] = { pressed: false, value: 0 }; pad.axes[0] = pad.axes[1] = 0;
    await tap(9); const open = !document.getElementById('menu').hidden; document.querySelector('input[value=bicycle]').focus(); await tap(13); await tap(15); const v = play.choice.vehicle; await tap(9); return { c, hint, open, v, riding: document.getElementById('menu').hidden }; });
  if (pad.c.throttle !== 0.5 || !pad.c.analog || pad.c.lean !== -1 || !(pad.c.stance < -0.4 && pad.c.stance > -0.7) || !pad.hint.startsWith('RT') || !pad.open || pad.v !== 'longboard' || !pad.riding) problems.push(`Gamepad: ${JSON.stringify(pad)}`);
  // The View button and C copy where you are; where the browser refuses, the next click does it.
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']); const pasted = async () => { await page.waitForTimeout(200); return page.evaluate(async () => { const t = await navigator.clipboard.readText(); await navigator.clipboard.writeText(''); return t; }); };
  await page.evaluate(() => window.tap(8)); const byPad = await pasted(); await page.keyboard.press('KeyC'); const byKey = await pasted(); await page.keyboard.press('Tab'); const byTab = await pasted(); await page.keyboard.press('KeyC'); await page.waitForTimeout(200); await page.screenshot({ path: 'test/shots/copied.png' });
  await page.evaluate(async () => { const c = navigator.clipboard, real = c.writeText.bind(c); await real(''); let first = true; c.writeText = (t) => (first ? ((first = false), Promise.reject(new Error('no'))) : real(t)); await window.tap(8); }); const refused = await pasted(); await page.mouse.click(600, 300); const byClick = await pasted();
  if (![byPad, byKey, byTab, byClick].every((t) => t.includes('course campus') && t.includes('vehicle at')) || refused) problems.push(`Copying the position gave ${JSON.stringify([byPad, byKey, byTab, refused, byClick].map((t) => t.slice(0, 80)))}`);
  await page.evaluate(() => { navigator.getGamepads = () => []; }); await page.screenshot({ path: 'test/shots/hints.png' });
  // Every vehicle brings its own course, and another can be chosen. The trolley only takes its own two riders.
  await page.keyboard.press('Escape');
  await page.getByText('Bathtub', { exact: true }).click(); const course = () => page.evaluate(() => [window.play.choice.level, document.getElementById('level').value, window.play.game.level.spec.name].join()); if ((await course()) !== 'bathnight,bathnight,Splash Landing') problems.push(`The bathtub picked ${await course()}`); await page.screenshot({ path: 'test/shots/menu-tub.png' });
  await page.locator('#level').selectOption('downhill'); if ((await course()) !== 'downhill,downhill,Down the Drain') problems.push(`Choosing a course gave ${await course()}`);
  await page.getByText('Shopping trolley', { exact: true }).click(); if (!(await page.locator('#rider').isDisabled())) problems.push('The trolley offers other riders');
  await page.getByText('Skateboard', { exact: true }).click(); await page.locator('#rider').selectOption('gran'); await page.waitForTimeout(400); await page.screenshot({ path: 'test/shots/menu-swapped.png' });
  if ((await page.evaluate(() => window.play.game.rider.spec.name)) !== 'Nana Bounce') problems.push('Swapping the rider did nothing');
  await page.locator('#level').selectOption('tears'); if ((await course()) !== 'tears,tears,Board to Tears') problems.push(`Choosing a harder course gave ${await course()}`); await page.screenshot({ path: 'test/shots/menu-harder.png' });
  const only = process.argv[2]?.split(',');
  // Every course draws from end to end, with nothing that hangs or fails.
  for (const name of await page.evaluate(() => [...document.querySelectorAll('#level option')].map((o) => o.value))) {
    await page.evaluate(async (l) => { const { play } = window; play.choice.level = l; play.ride(); const g = play.game; for (let x = 6; x < g.level.finish; x += 9) { const dx = x - g.focus.x; for (let b = g.world.getBodyList(); b; b = b.getNext()) if (g.riders.some((r) => Object.values(r.body).includes(b)) || b === g.vehicle.chassis || g.vehicle.wheels.some((w) => w.body === b)) { const p = b.getPosition(); b.setTransform({ x: p.x + dx, y: p.y }, b.getAngle()); } play.frame(1 / 60, { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false }); } }, name); }
  for (const [rider, vehicle, level, speed, stops] of [['', 'bicycle', 'milkrun', 11, [30, 74, 120]], ['', 'motorbike', 'trials', 11, [40, 98]], ['', 'skateboard', 'skatepark', 9, [30, 56]], ['', 'longboard', 'campus', 8, [26.5, 60]],
    ['', 'kickscooter', 'mall', 8, [26, 60]], ['', 'escooter', 'rushhour', 9, [38, 125]], ['', 'tandem', 'seafront', 8, [30, 100]], ['', 'penny', 'exhibition', 7, [30, 108]], ['', 'chair', 'firedrill', 8, [30, 60]], ['', 'pogo', 'garden', 7, [12, 30]],
    ['', 'unicycle', 'bigtop', 7, [30, 60]], ['', 'tub', 'bathnight', 8, [45, 110]], ['', 'trolley', 'aisle', 6, [20, 60]], ['', 'soapbox', 'derby', 8, [45, 110]], ['shark', 'soapbox', 'downhill', 9, [30]], ['gran', 'motorbike', 'quarry', 9, [30]]]) {
    if (only && !only.includes(vehicle)) continue;
    await page.evaluate(async ([r, v, l]) => { const { play } = window; play.choice.rider = r; play.choice.vehicle = v; play.choice.level = l; play.ride(); play.bot = (await import('/test/helpers.ts')).pilot; }, [rider, vehicle, level]);
    await page.waitForTimeout(500);
    for (const x of stops) {
      const at = await page.evaluate(([x, speed]) => { const { play } = window; for (let i = 0; i < 60 * 60 && play.game.focus.x < x; i++) { play.frame(1 / 60, play.bot(play.game, speed)); if (!play.game.rider.riding) break; } return [play.game.focus.x, play.game.cause]; }, [x, speed]);
      await page.screenshot({ path: `test/shots/${vehicle}-${x}.png` }); console.log(vehicle, 'at', at[0].toFixed(0), at[1] ?? '');
      if (at[1]) await page.evaluate(() => window.play.game.respawn());
    }
    // A spill: full speed, then the front wheel locks up under a hard lean forward.
    await page.evaluate(() => { const { play } = window; play.ride(); });
    await page.evaluate(() => { const { play } = window, go = (n, c) => { for (let i = 0; i < n; i++) play.frame(1 / 60, { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false, ...c }); }; go(100, { throttle: 1 }); go(1, { eject: true }); go(6, {}); });
    for (let i = 0; i < 3; i++) { await page.evaluate(() => { for (let i = 0; i < 22; i++) window.play.frame(1 / 60, { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false }); }); await page.screenshot({ path: `test/shots/${vehicle}-spill${i}.png` }); }
  }
  // The new tricks, each held for a picture: turned round, up on the tail, on a railing, a gate half open and a hatch on its way down.
  if (!only) for (const [name, vehicle, level, from, until] of [['turned', 'skateboard', 'skatepark', 0, 'way'], ['tail', 'skateboard', 'skatepark', 0, 'tail'], ['grind', 'skateboard', 'tears', 1, 'grind'], ['gate', 'bicycle', 'muck', 1, 'gate'], ['hatch', 'escooter', 'mile', 1, 'hatch']]) {
    const ok = await page.evaluate(async ([vehicle, level, from, until]) => {
      const { play } = window, { pilot } = await import('/test/helpers.ts'); play.choice.rider = ''; play.choice.vehicle = vehicle; play.choice.level = level; play.ride(); const g = play.game, rest = { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false }; if (from) { g.checkpoint = from; g.respawn(); }
      const go = (n, c) => { for (let i = 0; i < n; i++) play.frame(1 / 60, { ...rest, ...c }); }, near = (kind) => g.level.props.filter((p) => p.kind === kind && p.home.x > g.level.checkpoints[from] && p.home.x < g.level.checkpoints[from + 1])[0]; go(60, {});
      if (until === 'way') { go(30, { brake: 1 }); go(45, { throttle: 1 }); return g.vehicle.way < 0 && g.rider.riding; }
      if (until === 'tail') { go(150, { lean: -1 }); return g.vehicle.perched === 1 && g.rider.riding; }
      const p = near({ grind: 'rail', gate: 'gate', hatch: 'hatch' }[until]);
      for (let i = 0; i < 60 * 60 && g.rider.riding; i++) { play.frame(1 / 60, pilot(g, 5)); if (until === 'grind' ? Math.abs(g.focus.x - p.home.x) < 0.3 : p.open) { go(until === 'grind' ? 0 : 12, {}); return true; } } return false;
    }, [vehicle, level, from, until]);
    if (!ok) problems.push(`No picture of the ${name}`); await page.waitForTimeout(400); await page.evaluate(() => window.play.frame(0, { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false })); await page.screenshot({ path: `test/shots/trick-${name}.png` });
  }
} finally { await browser.close(); await server.close(); }
if (problems.length) { console.error('PROBLEMS', problems); process.exit(1); }
console.log('page ok');
