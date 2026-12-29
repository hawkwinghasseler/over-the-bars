// node test/browser.mjs : plays the real page in hidden Edge or Chrome and saves screenshots to test/shots.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
const server = await createServer({ server: { port: 5191, strictPort: true }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } }), problems = [];
page.on('pageerror', (e) => problems.push(String(e))); page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
try {
  await page.goto('http://localhost:5191/'); await page.waitForTimeout(1200); await page.screenshot({ path: 'test/shots/menu.png' });
  // Changing vehicle while the game runs must not stop it.
  await page.getByText('Dirt bike', { exact: true }).click(); await page.waitForTimeout(500);
  const ticking = await page.evaluate(async () => { const t = window.play.game.time; await new Promise((r) => setTimeout(r, 300)); return window.play.game.time > t; });
  if (!ticking) problems.push('The game froze after changing vehicle'); await page.screenshot({ path: 'test/shots/menu-dirtbike.png' });
  await page.getByText('Town bike', { exact: true }).click();
  // The keyboard works: hold Up for a moment and the bike moves off.
  await page.getByRole('button', { name: 'Ride' }).click(); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowUp');
  const moved = await page.evaluate(() => window.play.game.focus.x); if (!(moved > 7)) problems.push(`Holding Up only got to x = ${moved}`);
  // The bathtub has no engine, so it brings its own course. The trolley only takes its own two riders.
  await page.getByRole('button', { name: 'Ride' }).waitFor({ state: 'hidden' }); await page.keyboard.press('Escape');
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
