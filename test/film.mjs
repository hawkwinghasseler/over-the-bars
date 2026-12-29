// node test/film.mjs FOLDER : saves a short ride and spill as numbered frames, 25 a second.
import fs from 'node:fs';import { createServer } from 'vite';import { chromium } from 'playwright-core';
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const only = process.argv[3]?.split(','), port = 5192 + (Number(process.argv[4]) || 0); // which vehicles, and a number so several can run at once
const server = await createServer({ server: { port, strictPort: true }, logLevel: 'error' }); await server.listen();
const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL ?? 'msedge', headless: true }), page = await browser.newPage({ viewport: { width: 960, height: 540 } });
await page.goto(`http://localhost:${port}/`); await page.waitForTimeout(800); let n = 0;
for (const [rider, vehicle, level, checkpoint, speed, ride, off] of [['', 'skateboard', 'quarry', 1, 7, 113, 119], ['', 'pogo', 'quarry', 0, 7, 20, 29], ['', 'tandem', 'quarry', 0, 9, 50, 60], ['', 'unicycle', 'quarry', 0, 7, 32, 38], ['', 'penny', 'downhill', 0, 7, 50, 60], ['', 'tub', 'downhill', 0, 8, 60, 72], ['', 'trolley', 'downhill', 0, 8, 50, 62], ['', 'soapbox', 'downhill', 0, 9, 50, 62]]) {
  if (only && !only.includes(vehicle)) continue;
  await page.evaluate(async ([r, v, l, c]) => { const { play } = window; Object.assign(play.choice, { rider: r, vehicle: v, level: l }); play.ride(); play.frame(1 / 120, { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false }); play.bot = (await import('/test/helpers.ts')).pilot; play.game.checkpoint = c; play.game.respawn(); }, [rider, vehicle, level, checkpoint]);
  await page.waitForTimeout(400);
  const step = (rec, eject) => page.evaluate(([rec, speed, eject]) => { const { play } = window, k = rec ? 1 : 25; for (let i = 0; i < k; i++) play.frame(1 / 24, { ...play.bot(play.game, speed), eject }); return play.game.focus.x; }, [rec, speed, eject]);
  let x = 0, t = 0; while ((x = await step(false, false)) < ride - 8 && t++ < 60);
  let after = 0;
  for (let i = 0; i < 170 && after < 40; i++) { x = await step(true, x > off); if (await page.evaluate(() => !window.play.game.rider.riding)) after++; await page.screenshot({ path: `${out}/${String(n++).padStart(4, '0')}.jpg`, quality: 85, type: 'jpeg' }); }
}
await browser.close(); await server.close(); console.log(n, 'frames');
