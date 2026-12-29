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
  await page.evaluate(() => { navigator.getGamepads = () => []; }); await page.screenshot({ path: 'test/shots/hints.png' });
  // The bathtub has no engine, so it brings its own course. The trolley only takes its own two riders.
  await page.keyboard.press('Escape');
  await page.getByText('Bathtub', { exact: true }).click(); if (!(await page.getByLabel(/Down the Drain/).isChecked())) problems.push('The bathtub did not pick the downhill course');
  await page.getByText('Shopping trolley', { exact: true }).click(); if (!(await page.locator('#rider').isDisabled())) problems.push('The trolley offers other riders');
  await page.getByText('Skateboard', { exact: true }).click(); await page.locator('#rider').selectOption('gran'); await page.waitForTimeout(400); await page.screenshot({ path: 'test/shots/menu-swapped.png' });
  if ((await page.evaluate(() => window.play.game.rider.spec.name)) !== 'Nana Bounce') problems.push('Swapping the rider did nothing');
  const only = process.argv[2]?.split(',');
  for (const [rider, vehicle, level, speed, stops] of [['', 'bicycle', 'quarry', 8, [30, 87, 187]], ['', 'motorbike', 'scrapyard', 11, [43, 152]], ['', 'skateboard', 'quarry', 7, [60, 111.2]], ['', 'longboard', 'scrapyard', 8, [17.7, 40]],
    ['', 'kickscooter', 'scrapyard', 8, [17.7, 43]], ['', 'escooter', 'quarry', 9, [60, 108]], ['', 'tandem', 'quarry', 7, [30, 108]], ['', 'penny', 'quarry', 7, [30, 108]], ['', 'chair', 'downhill', 8, [30, 60]], ['', 'pogo', 'quarry', 7, [12, 30]],
    ['', 'unicycle', 'quarry', 7, [30, 60]], ['', 'tub', 'downhill', 8, [45, 110]], ['', 'trolley', 'downhill', 8, [45, 110]], ['', 'soapbox', 'downhill', 9, [45, 110]], ['shark', 'soapbox', 'downhill', 9, [30]], ['gran', 'motorbike', 'quarry', 9, [30]]]) {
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
} finally { await browser.close(); await server.close(); }
if (problems.length) { console.error('PROBLEMS', problems); process.exit(1); }
console.log('page ok');
