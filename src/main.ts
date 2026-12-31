import { Trail } from './debug';
import { hints, Input, permit, type Press } from './input';
import ridersData from './data/riders.json';
import vehiclesData from './data/vehicles.json';
import { bodyPlan } from './sim/bodyplan';
import { type CrashCause, DT, Game } from './sim/game';
import type { LevelSpec } from './sim/level';
import { type Controls, crewOf, REST, type RiderSpec, type VehicleSpec } from './sim/types';
import { mix } from './sim/units';
import { Figures, rigData } from './view/figures';
import { type Camera, Scenery } from './view/scenery';

const riders = ridersData as Record<string, RiderSpec>, vehicles = vehiclesData as unknown as Record<string, VehicleSpec>;
const files = Object.fromEntries(Object.entries(import.meta.glob<LevelSpec>('./data/levels/*.json', { eager: true, import: 'default' })).map(([k, v]) => [k.replace(/.*\/|\.json/g, ''), v]));
// Courses for anything first, then the one made for each vehicle, in the order of the vehicles, then the harder ones.
const own = (which: 'course' | 'harder') => Object.values(vehicles).map((v) => v[which]).filter((id) => id !== undefined), made = [...own('course'), ...own('harder')], levels = Object.fromEntries([...Object.keys(files).filter((id) => !made.includes(id)), ...made].map((id) => [id, files[id]]));
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const scene = $<HTMLCanvasElement>('scene'), front = $<HTMLCanvasElement>('figures'), menu = $<HTMLFormElement>('menu'), note = $('note');
const gl = front.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: true });
if (!gl) { document.body.textContent = 'This game needs WebGL 2. Try a current Chrome, Edge or Firefox.'; throw new Error('no WebGL 2'); }
const scenery = new Scenery(scene.getContext('2d')!), figures = new Figures(gl);

/** `rider` empty means the vehicle's own. */
const choice = { rider: '', vehicle: 'bicycle', level: 'quarry' };
let game!: Game, playing = false, noteUntil = 0;
const camera: Camera = { x: 0, y: 0, zoom: 80 };

const CHILDREN = new Set(Object.values(vehicles).filter((v) => v.closed).flatMap((v) => [v.rider, ...(v.crew ?? []).map((c) => c.rider)]));
function start() {
  const v = vehicles[choice.vehicle], crew = crewOf(v, choice.rider).map((id) => ({ spec: riders[id], plan: bodyPlan(rigData(riders[id].art)) }));
  game = new Game(levels[choice.level], crew, v);
  void figures.use(crew.map((c) => c.spec.art), v.art);
  camera.x = game.focus.x; camera.y = game.focus.y; note.hidden = true;
}
function options(box: string, name: keyof typeof choice, all: Record<string, { name: string; blurb: string }>) {
  for (const [id, o] of Object.entries(all)) {
    const label = document.createElement('label'), input = document.createElement('input'), b = document.createElement('b'), span = document.createElement('span');
    Object.assign(input, { type: 'radio', name, value: id, checked: choice[name] === id }); b.textContent = o.name; span.textContent = o.blurb;
    input.addEventListener('change', () => { choice[name] = id; start(); });
    label.append(input, b, span); $(box).append(label);
  }
}
options('vehicles', 'vehicle', vehicles);
const pick = $<HTMLSelectElement>('rider'), where = $<HTMLSelectElement>('level');
for (const [label, ids] of [['For anything', Object.keys(levels).filter((id) => !made.includes(id))], ['Made for one vehicle', own('course')], ['Harder, made for one vehicle', own('harder')]] as const) {
  const group = document.createElement('optgroup'); group.label = label; where.append(group);
  for (const id of ids) group.append(new Option(made.includes(id) ? `${levels[id].name} (${Object.values(vehicles).find((v) => v.course === id || v.harder === id)!.name})` : levels[id].name, id));
}
/** The rider list for the chosen vehicle, its own rider first. */
function about() {
  const v = vehicles[choice.vehicle], own = [v.rider, ...(v.crew ?? []).map((c) => c.rider)], fits = v.closed ? [] : v.only ? v.only.filter((id) => id !== v.rider) : Object.keys(riders).filter((id) => id !== v.rider && !CHILDREN.has(id));
  $('about').textContent = v.blurb; choice.rider = '';
  if (v.course) choice.level = v.course; tell();
  pick.replaceChildren(new Option(own.map((id) => riders[id].name).join(' and '), ''), ...fits.map((id) => new Option(riders[id].name, id))); pick.disabled = v.closed === true; who();
}
function tell() { where.value = choice.level; $('course').textContent = levels[choice.level].blurb; }
function who() { $('who').textContent = riders[choice.rider || vehicles[choice.vehicle].rider].blurb; }
pick.addEventListener('change', () => { choice.rider = pick.value; who(); start(); });
where.addEventListener('change', () => { choice.level = where.value; tell(); start(); });
$('vehicles').addEventListener('change', () => { about(); start(); }); about();
function show(open: boolean) { playing = !open; menu.hidden = !open; $('hud').hidden = open; note.hidden = true;  if (open) menu.querySelector<HTMLElement>('[type=submit]')!.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur(); start(); }
/** Full screen also lets the game keep Ctrl+W and Esc for itself, where the browser allows it. */
function ride() {
  const wide = $<HTMLInputElement>('wide').checked, { keyboard } = navigator as { keyboard?: { lock(codes: string[]): Promise<void> } };
  if (wide && !document.fullscreenElement) document.documentElement.requestFullscreen?.().then(() => keyboard?.lock(['KeyW', 'KeyN', 'KeyT', 'KeyD', 'ArrowLeft', 'ArrowRight', 'AltLeft', 'AltRight', 'Escape'])).catch(() => {}); // refused without a real key press or click: play in the window
  show(false);
}
menu.addEventListener('submit', (e) => { e.preventDefault(); ride(); });

const CAUSE: Record<CrashCause, string> = { head: 'Landed on your head', body: 'Took it in the ribs', grip: 'Shaken loose', jumped: 'Jumped clear', fell: 'Gone', missed: 'Missed the board', lost: 'Thrown out of the basket', toppled: 'Toppled over' };
function say(title: string, text: string, seconds = Infinity) { note.querySelector('strong')!.textContent = title; note.querySelector('span')!.textContent = text; note.hidden = false; noteUntil = performance.now() + seconds * 1000; }

// Browsers from the Steam Deck's app store are shut off from gamepads until told otherwise.
const command = permit(navigator.userAgent, 'brave' in navigator), code = $('deck').querySelector('code')!, copy = $('deck').querySelector('button')!;
code.textContent = command; copy.addEventListener('click', () => { navigator.clipboard.writeText(command ?? '').then(() => { copy.textContent = 'Copied'; }).catch(() => { getSelection()?.selectAllChildren(code); }); });

const trail = new Trail(), told = $('copied');
let toldUntil = 0, waiting = '';
function tellCopied(text: string, seconds: number) { told.textContent = text; told.hidden = false; toldUntil = performance.now() + seconds * 1000; }
/** Puts where you are, and how you got there, on the clipboard. Some browsers only allow that on a key, click or touch, not on a gamepad button: then the next one does it. */
function copyPlace(text: string) {
  const done = () => { waiting = ''; tellCopied('Position copied', 2.5); }, refused = () => { waiting = text; tellCopied('Click, tap the screen or press a key to copy your position', 15); };
  try { navigator.clipboard.writeText(text).then(done, refused); } catch { refused(); } // there is no clipboard at all on a page without https
}
for (const type of ['click', 'keydown'] as const) addEventListener(type, () => { if (waiting) copyPlace(waiting); });
let jump = false, hinted = '', padded = '';
const input = new Input(() => playing, (p) => {
  if (p === 'bail') jump = true;
  else if (p === 'retry') { if (game.finished) start(); else game.respawn(); note.hidden = true; }
  else if (p === 'copy') copyPlace(trail.report(game, { level: choice.level, vehicle: choice.vehicle, rider: choice.rider }, { ...camera, high: scene.height / camera.zoom }));
  else if (p === 'menu') { input.clear(); if (playing) show(true); else ride(); }
  else steer(p);
});
/** The menu from a gamepad: up and down go from row to row, left and right along a row or through the list of riders or courses. */
function steer(p: Press) {
  const rows: HTMLElement[][] = [], all = [...menu.querySelectorAll<HTMLElement>('input, select, button')].filter((e) => !e.closest('details') && !(e as HTMLInputElement).disabled);
  for (const e of all) { const last = rows[rows.length - 1]; if (last?.length === 1 && (e as HTMLInputElement).name === 'vehicle' && (last[0] as HTMLInputElement).name === 'vehicle') last.push(e); else rows.push([e]); }
  let row = rows.findIndex((r) => r.includes(document.activeElement as HTMLElement)), col = Math.max(0, rows[row]?.indexOf(document.activeElement as HTMLElement) ?? 0);
  const here = rows[row]?.[col];
  if (p === 'select') { here?.click(); return; }
  if ((p === 'left' || p === 'right') && here instanceof HTMLSelectElement) { here.selectedIndex = Math.min(here.length - 1, Math.max(0, here.selectedIndex + (p === 'right' ? 1 : -1))); here.dispatchEvent(new Event('change')); return; }
  if (p === 'up' || p === 'down') row = Math.min(rows.length - 1, Math.max(0, row + (p === 'down' ? 1 : -1))); else col += p === 'right' ? 1 : -1;
  const to = rows[row]?.[Math.min(rows[row].length - 1, Math.max(0, col))]; if (!to) return;
  to.focus(); if (to instanceof HTMLInputElement && to.type === 'radio') to.click();
}
const controls = (): Controls => ({ ...input.read(), eject: jump });

function frame(dt: number, c: Controls) {
  // The menu shows the chosen rider parked at the start.
  const steps = Math.round(dt / DT);
  for (let i = 0; i < steps; i++) { game.step(playing ? { ...c, eject: c.eject && i === 0 } : REST); }
  if (playing) trail.note(game, c, dt);
  for (const e of game.drain()) {
    if (e.type === 'thud') scenery.puff(e.x, e.y, e.force);
    else if (e.type === 'smash') scenery.smash(e.x, e.y, game.vehicle.speed);
    else if (!playing) continue;
    else if (e.type === 'checkpoint') say(`Checkpoint ${game.checkpoint}`, '', 1.2);
    else if (e.type === 'flip') say(`${['', '', 'Double ', 'Triple '][e.turns] ?? `${e.turns} × `}${e.back ? 'backflip' : 'front flip'}!`.replace(/^./, (a) => a.toUpperCase()), '', 1.4);
    else if (e.type === 'finish') say(`Finished in ${game.time.toFixed(1)} s`, `${game.crashes === 0 ? 'Not a single crash.' : `${game.crashes} ${game.crashes === 1 ? 'crash' : 'crashes'}.`} ${game.flips ? `${game.flips} ${game.flips === 1 ? 'flip' : 'flips'} landed. ` : ''}${input.device === 'pad' ? 'Y to ride again, Menu button for the menu.' : 'R to ride again, Esc for the menu.'}`);
  }
  if (playing && !game.rider.riding) say(CAUSE[game.cause!], `Thrown ${game.thrown.toFixed(1)} m. ${input.device === 'pad' ? 'Y' : 'R'} to try again.`);
  if (performance.now() > noteUntil) note.hidden = true; if (performance.now() > toldUntil) { told.hidden = true; waiting = ''; }
  const hint = hints(vehicles[choice.vehicle], input.device); if (hint !== hinted) $('keys').textContent = hinted = hint;
  $('clock').textContent = game.time.toFixed(1); $('crashes').textContent = `Crashes ${game.crashes}`;

  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  for (const c of [scene, front]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const f = game.focus, v = (game.rider.riding ? game.vehicle.chassis : game.rider.body.torso).getLinearVelocity(), speed = Math.hypot(v.x, v.y);
  const zoom = playing ? h / ((game.level.marks.length ? 10.5 : 6) + Math.min(speed, 18) * 0.3) : h / 4.6, k = 1 - Math.exp(-dt * 5), slow = 1 - Math.exp(-dt * 1.8);
  const aside = playing || innerWidth < 800 ? 0 : 200 * dpr; // keep clear of the menu
  camera.zoom = mix(camera.zoom, zoom, slow);
  camera.x = mix(camera.x, f.x + (playing ? 1.2 + v.x * 0.22 : 0.05) - aside / zoom, k); camera.y = mix(camera.y, f.y + (playing ? 1 : 0.55), k);
  scenery.draw(game, w, h, camera, dt); figures.draw(game, w, h, camera, dt);
}
show(true);
let last = performance.now(), owed = 0, manual = false;
requestAnimationFrame(function loop(now) {
  input.poll();
  if (!playing) { const s = input.status(); if (s !== padded) $('pad').textContent = padded = s; $('deck').hidden = !command || input.found; }
  if (!manual) {
    owed = Math.min(0.1, owed + (now - last) / 1000); last = now;
    const dt = Math.floor(owed / DT) * DT;
    if (dt > 0) { owed -= dt; frame(dt, controls()); jump = false; }
  } else last = now;
  requestAnimationFrame(loop);
});
// For the browser check: lets a script play frame by frame.
Object.assign(window, { play: { input, get game() { return game; }, choice, ride: () => show(false), /** Draws the scene as seen from so far off, this many metres high. */ look: (dx: number, dy: number, high: number) => { manual = true; const f = game.focus; Object.assign(camera, { x: f.x + dx, y: f.y + dy, zoom: scene.height / high }); scenery.draw(game, scene.width, scene.height, camera, 0); figures.draw(game, scene.width, scene.height, camera, 0); }, frame: (dt: number, c: Controls) => { manual = true; frame(dt, c); } } });
