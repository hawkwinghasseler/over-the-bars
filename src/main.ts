import ridersData from './data/riders.json';
import vehiclesData from './data/vehicles.json';
import { bodyPlan } from './sim/bodyplan';
import { type CrashCause, DT, Game } from './sim/game';
import type { LevelSpec } from './sim/level';
import { type Controls, crewOf, type RiderSpec, type VehicleSpec } from './sim/types';
import { mix } from './sim/units';
import { Figures, rigData } from './view/figures';
import { type Camera, Scenery } from './view/scenery';

const riders = ridersData as Record<string, RiderSpec>, vehicles = vehiclesData as unknown as Record<string, VehicleSpec>;
const levels = Object.fromEntries(Object.entries(import.meta.glob<LevelSpec>('./data/levels/*.json', { eager: true, import: 'default' })).map(([k, v]) => [k.replace(/.*\/|\.json/g, ''), v]));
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
options('vehicles', 'vehicle', vehicles); options('levels', 'level', levels);
const pick = $<HTMLSelectElement>('rider');
/** The rider list for the chosen vehicle, its own rider first. */
function about() {
  const v = vehicles[choice.vehicle], own = [v.rider, ...(v.crew ?? []).map((c) => c.rider)], fits = v.closed ? [] : v.only ? v.only.filter((id) => id !== v.rider) : Object.keys(riders).filter((id) => id !== v.rider && !CHILDREN.has(id));
  $('about').textContent = v.blurb; choice.rider = '';
  if (v.course) { choice.level = v.course; for (const i of $('levels').querySelectorAll('input')) i.checked = i.value === v.course; }
  pick.replaceChildren(new Option(own.map((id) => riders[id].name).join(' and '), ''), ...fits.map((id) => new Option(riders[id].name, id))); pick.disabled = v.closed === true; who();
}
function who() { $('who').textContent = riders[choice.rider || vehicles[choice.vehicle].rider].blurb; }
pick.addEventListener('change', () => { choice.rider = pick.value; who(); start(); });
$('vehicles').addEventListener('change', () => { about(); start(); }); about();
function show(open: boolean) { playing = !open; menu.hidden = !open; $('hud').hidden = open; note.hidden = true; $('keys').textContent = `${vehicles[choice.vehicle].keys} · E bail out · R retry · Esc menu`; if (open) menu.querySelector('button')!.focus({ preventScroll: true }); else (document.activeElement as HTMLElement | null)?.blur(); start(); }
menu.addEventListener('submit', (e) => { e.preventDefault(); show(false); });

const CAUSE: Record<CrashCause, string> = { head: 'Landed on your head', body: 'Took it in the ribs', grip: 'Shaken loose', jumped: 'Jumped clear', fell: 'Gone', missed: 'Missed the board' };
function say(title: string, text: string, seconds = Infinity) { note.querySelector('strong')!.textContent = title; note.querySelector('span')!.textContent = text; note.hidden = false; noteUntil = performance.now() + seconds * 1000; }

const keys = new Set<string>();
let jump = false;
const held = (...names: string[]) => names.some((k) => keys.has(k));
addEventListener('keydown', (e) => {
  if (!playing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyE') jump = true;
  if (e.code === 'KeyR' || e.code === 'Enter') { if (game.finished) start(); else game.respawn(); note.hidden = true; }
  if (e.code === 'Escape') { keys.clear(); show(true); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
const pair = (minus: boolean, plus: boolean) => (plus ? 1 : 0) - (minus ? 1 : 0);
/** Arrows are power and lean, W and S are the legs. With nothing to power, Up and Down are the legs as well. */
const controls = (): Controls => {
  const up = held('ArrowUp'), down = held('ArrowDown'), legs = !!vehicles[choice.vehicle].engine.pogo;
  return { throttle: up && !legs ? 1 : 0, brake: down && !legs ? 1 : 0, lean: pair(held('ArrowLeft', 'KeyA'), held('ArrowRight', 'KeyD')), stance: pair(held('KeyS', 'Space') || (legs && down), held('KeyW') || (legs && up)), eject: jump };
};

function frame(dt: number, input: Controls) {
  // The menu shows the chosen rider parked at the start.
  const steps = Math.round(dt / DT);
  for (let i = 0; i < steps; i++) { game.step(playing ? { ...input, eject: input.eject && i === 0 } : { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false }); }
  for (const e of game.drain()) {
    if (e.type === 'thud') scenery.puff(e.x, e.y, e.force);
    else if (e.type === 'smash') scenery.smash(e.x, e.y, game.vehicle.speed);
    else if (!playing) continue;
    else if (e.type === 'checkpoint') say('Checkpoint', '', 1.2);
    else if (e.type === 'finish') say(`Finished in ${game.time.toFixed(1)} s`, `${game.crashes === 0 ? 'Not a single crash.' : `${game.crashes} ${game.crashes === 1 ? 'crash' : 'crashes'}.`} R to ride again, Esc for the menu.`);
  }
  if (playing && !game.rider.riding) say(CAUSE[game.cause!], `Thrown ${game.thrown.toFixed(1)} m. R to try again.`);
  if (performance.now() > noteUntil) note.hidden = true;
  $('clock').textContent = game.time.toFixed(1); $('crashes').textContent = `Crashes ${game.crashes}`;

  const dpr = Math.min(2, devicePixelRatio || 1), w = Math.round(innerWidth * dpr), h = Math.round(innerHeight * dpr);
  for (const c of [scene, front]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const f = game.focus, v = (game.rider.riding ? game.vehicle.chassis : game.rider.body.torso).getLinearVelocity(), speed = Math.hypot(v.x, v.y);
  const zoom = playing ? h / (6 + Math.min(speed, 18) * 0.3) : h / 4.6, k = 1 - Math.exp(-dt * 5), slow = 1 - Math.exp(-dt * 1.8);
  const aside = playing || innerWidth < 800 ? 0 : 200 * dpr; // keep clear of the menu
  camera.zoom = mix(camera.zoom, zoom, slow);
  camera.x = mix(camera.x, f.x + (playing ? 1.2 + v.x * 0.22 : 0.05) - aside / zoom, k); camera.y = mix(camera.y, f.y + (playing ? 1 : 0.55), k);
  scenery.draw(game, w, h, camera, dt); figures.draw(game, w, h, camera, dt);
}
show(true);
let last = performance.now(), owed = 0, manual = false;
requestAnimationFrame(function loop(now) {
  if (!manual) {
    owed = Math.min(0.1, owed + (now - last) / 1000); last = now;
    const dt = Math.floor(owed / DT) * DT;
    if (dt > 0) { owed -= dt; frame(dt, controls()); jump = false; }
  } else last = now;
  requestAnimationFrame(loop);
});
// For the browser check: lets a script play frame by frame.
Object.assign(window, { play: { get game() { return game; }, choice, ride: () => show(false), frame: (dt: number, c: Controls) => { manual = true; frame(dt, c); } } });
