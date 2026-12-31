import type { Game } from '../sim/game';
import { DECK, type Level, type LevelSpec, type Prop, rampOutline, type Route } from '../sim/level';
import { mix } from '../sim/units';
import { INK, Pen, type Place, seeded } from './pen';
import { dress, PLACES, type Standing } from './places';

export interface Camera { x: number; y: number; zoom: number }
interface P2 { x: number; y: number }
interface Puff { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }
interface Splinter { x: number; y: number; vx: number; vy: number; a: number; spin: number; w: number; age: number }

/** Height of a deck at x. */
const near = (top: { x: number; y: number }[], x: number) => { const i = Math.max(1, top.findIndex((p) => p.x >= x)), a = top[i - 1], b = top[i]; return b.x > a.x ? a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) : b.y; };

/** Everything except the rider and vehicle: sky, hills, ground, props, flags and dust. */
export class Scenery {
  private dust: Puff[] = [];
  private splinters: Splinter[] = [];
  /** How far each gate has been lifted, 0 to 1. */
  private lifted = new WeakMap<Prop, number>();
  /** Per level: how far along the surface each point is, and the general lie of the land every two metres, which the background follows. */
  private lie: { level: Level; along: number[]; from: number; trend: number[] } | null = null;
  private dressed: { spec: LevelSpec; things: Standing[] } | null = null;
  constructor(private c: CanvasRenderingContext2D) {}

  puff(x: number, y: number, force: number) {
    const n = Math.min(9, 2 + force / 25);
    for (let i = 0; i < n && this.dust.length < 160; i++) this.dust.push({ x, y, vx: (Math.random() - 0.5) * 3, vy: Math.random() * 1.8, age: 0, life: 0.35 + Math.random() * 0.45, size: 0.06 + Math.random() * 0.1 });
  }

  smash(x: number, y: number, vx: number) {
    for (let i = 0; i < 7; i++) this.splinters.push({ x, y, vx: vx * 0.5 + (Math.random() - 0.5) * 5, vy: 1 + Math.random() * 4, a: Math.random() * 6, spin: (Math.random() - 0.5) * 16, w: 0.15 + Math.random() * 0.2, age: 0 });
  }

  draw(g: Game, w: number, h: number, cam: Camera, dt: number) {
    const { c } = this, s = g.level.spec, sky = c.createLinearGradient(0, 0, 0, h);
    c.setTransform(1, 0, 0, 1, 0, 0); sky.addColorStop(0, s.sky[1]); sky.addColorStop(1, s.sky[0]); c.fillStyle = sky; c.fillRect(0, 0, w, h);
    const place = PLACES[s.place ?? 'quarry'], far = this.distance(g.level, cam, h);
    if (!place.indoors) { this.weather(w, h, far); this.hills(w, h, far, 0.12, h * 0.5, s.hills[0], 1.7); }
    this.skyline(w, h, far, place); if (!place.indoors) this.hills(w, h, far, 0.3, h * 0.7, s.hills[1], 4.1);
    c.setTransform(cam.zoom, 0, 0, -cam.zoom, w / 2 - cam.x * cam.zoom, h / 2 + cam.y * cam.zoom);
    c.lineJoin = 'round'; c.lineCap = 'round';
    const left = cam.x - w / 2 / cam.zoom - 2, right = cam.x + w / 2 / cam.zoom + 2, seen = (x: number) => x > left && x < right;
    this.beside(g.level, left, right, s.sky[0]);
    const { marks } = g.level, end = marks.length ? marks[marks.length - 1] : { x: g.level.finish, y: g.level.heightAt(g.level.finish) };
    g.level.checkpoints.slice(1).forEach((x, i) => seen(x) && this.flag(x, marks.length ? marks[i + 1].y : g.level.heightAt(x), g.checkpoint > i ? '#3f9a5f' : marks.length && g.checkpoint === i ? '#f6c945' : '#f6ead0', i + 1)); // on a built course the next one stands out
    if (seen(end.x)) this.finish(end.x - (marks.length ? 1.6 : 0), end.y);
    this.ground(g, left, right, cam.y - h / cam.zoom, s.ground, place);
    for (const r of g.level.routes) if (r.top[0].x < right && r.top[r.top.length - 1].x > left) this.route(g, r, place.route);
    for (const b of g.level.blocks) if (b.some((p) => seen(p.x))) this.block(b, s.ground, place);
    for (const a of g.level.arrows) if (seen(a.x)) this.arrow(a);
    for (const p of g.level.props) if ((p.body.isActive() || p.kind === 'gate') && seen(p.body.getPosition().x)) { if (!this.trick(g, p, place, dt)) this.prop(g, p, place); } else if (p.kind === 'rail' && p.home.x - p.w / 2 < right && p.home.x + p.w / 2 > left) this.trick(g, p, place, dt);
    this.splinters = this.splinters.filter((p) => (p.age += dt) < 1.6);
    for (const p of this.splinters) {
      p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
      const floor = g.level.heightAt(p.x) + 0.04; if (p.y < floor && p.y > floor - 0.5) { p.y = floor; p.vy *= -0.3; p.vx *= 0.7; p.spin *= 0.5; }
      c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = place.crate ? '#e2c79a' : '#c98d4e'; c.strokeStyle = INK; c.lineWidth = 0.022; c.beginPath(); c.rect(-p.w / 2, -0.035, p.w, 0.07); c.fill(); c.stroke(); c.restore();
    }
    this.dust = this.dust.filter((d) => (d.age += dt) < d.life);
    for (const d of this.dust) { d.x += d.vx * dt; d.y += d.vy * dt; c.globalAlpha = 0.5 * (1 - d.age / d.life); c.fillStyle = s.ground[1]; c.beginPath(); c.arc(d.x, d.y, d.size * (1 + d.age * 1.5), 0, 7); c.fill(); }
    c.globalAlpha = 1;
  }

  /** Where the background thinks the camera is, in pixels. It leaves out the zoom, which would drag everything far away sideways, and the general slope of the course, which would lift it off the horizon. */
  private distance(level: Level, cam: Camera, h: number) {
    if (this.lie?.level !== level) {
      const pts = level.points, along = [0], from = pts[0].x, end = pts[pts.length - 1].x, raw: number[] = []; for (let i = 1; i < pts.length; i++) along.push(along[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      for (let x = from; x <= end; x += 2) raw.push(level.heightAt(x)); const known = raw.map((y) => (Number.isFinite(y) ? y : 0));
      const soft = (a: number[]) => { const t = [0]; for (const y of a) t.push(t[t.length - 1] + y); return a.map((_, i) => { const lo = Math.max(0, i - 12), hi = Math.min(a.length, i + 13); return (t[hi] - t[lo]) / (hi - lo); }); };
      this.lie = { level, along, from, trend: soft(soft(known)) };
    }
    const { trend, from } = this.lie, at = Math.min(trend.length - 1.001, Math.max(0, (cam.x - from) / 2)), i = Math.floor(at), k = h / 9;
    return { x: cam.x * k, y: (cam.y - mix(trend[i], trend[i + 1] ?? trend[i], at - i)) * k };
  }

  /** Sun and slow clouds. */
  private weather(w: number, h: number, far: P2) {
    const { c } = this; c.fillStyle = '#fff6dc'; c.globalAlpha = 0.35; c.beginPath(); c.arc(w * 0.76, h * 0.2, h * 0.1, 0, 7); c.fill(); c.globalAlpha = 0.8; c.beginPath(); c.arc(w * 0.76, h * 0.2, h * 0.065, 0, 7); c.fill();
    c.globalAlpha = 0.5; const gap = h * 0.9, shift = far.x * 0.04;
    for (let i = Math.floor(shift / gap) - 1; i * gap - shift < w + gap; i++) { const r = seeded(i + 900), x = i * gap - shift + r() * gap * 0.4, y = h * (0.1 + r() * 0.2), k = h * (0.03 + r() * 0.025); c.beginPath(); for (const [a, b, q] of [[-1.7, 0, 0.7], [-0.7, -0.5, 1], [0.5, -0.7, 1.1], [1.6, -0.1, 0.8]]) { c.moveTo(x + a * k, y + b * k); c.arc(x + a * k, y + b * k, q * k, 0, 7); } c.rect(x - 1.7 * k, y - 0.1 * k, 3.4 * k, 0.8 * k); c.fill(); }
    c.globalAlpha = 1;
  }

  /** Buildings, rock faces or works in the middle distance. */
  private skyline(w: number, h: number, far: P2, place: Place) {
    const { c } = this, k = h / 14, step = place.skyline.width * k, shift = far.x * 0.2, pen = new Pen(c, 0);
    for (let i = Math.floor(shift / step); i * step - shift < w; i++) { c.save(); c.translate(i * step - shift, h * 0.64 + far.y * 0.06); c.scale(k, -k); place.skyline.draw(pen, seeded(i + 500)); c.restore(); }
  }

  /** What stands beside the track, with a little haze over it so that riders and obstacles stay easy to see. */
  private beside(level: Level, left: number, right: number, haze: string) {
    if (this.dressed?.spec !== level.spec) this.dressed = { spec: level.spec, things: dress(level, PLACES[level.spec.place ?? 'quarry']) };
    const { c } = this, pen = new Pen(c, 0.028, '#3a3436');
    for (const t of this.dressed.things) if (t.x < right && t.x + t.width > left) { c.save(); c.translate(t.x, t.y); t.draw(pen, seeded(t.seed)); c.restore(); }
    c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 0.3; c.fillStyle = haze; c.fillRect(0, 0, c.canvas.width, c.canvas.height); c.restore();
  }

  private hills(w: number, h: number, far: P2, depth: number, base: number, colour: string, seed: number) {
    const { c } = this, shift = far.x * depth;
    c.fillStyle = colour; c.beginPath(); c.moveTo(-24, h);
    for (let x = -(((shift % 24) + 24) % 24); x <= w + 24; x += 24) { const u = ((x + shift) / h) * 2; c.lineTo(x, base + far.y * depth * 0.3 - h * (0.07 * Math.sin(u * 1.3 + seed) + 0.05 * Math.sin(u * 2.9 + seed * 2) + 0.02 * Math.sin(u * 7.1))); }
    c.lineTo(w + 24, h); c.fill();
  }

  private ground(g: Game, left: number, right: number, floor: number, [soil, top]: [string, string], place: Place) {
    const { c } = this, pts = g.level.points.slice(1, -1);
    let a = pts.findIndex((p) => p.x > left) - 2, b = pts.findIndex((p) => p.x > right) + 1;
    a = Math.max(0, a); if (b <= 0) b = pts.length;
    const part = pts.slice(a, b), path = () => { c.beginPath(); part.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); };
    path(); c.lineTo(part[part.length - 1].x, floor); c.lineTo(part[0].x, floor); c.closePath(); c.save(); c.clip();
    c.fillStyle = soil; c.fillRect(left - 60, floor - 1, right - left + 120, 200);
    // Layers that follow the surface, darker further down, and odds and ends buried in them.
    for (const [depth, shade] of [[4.6, '#00000022'], [2.7, '#00000018'], [1.25, '#ffffff0c']] as const) { c.save(); c.translate(0, -depth); path(); c.lineTo(part[part.length - 1].x, floor - 9); c.lineTo(part[0].x, floor - 9); c.closePath(); c.fillStyle = shade; c.fill(); c.restore(); }
    const pen = new Pen(c, 0), rim = new Pen(c, 0.018);
    for (let i = Math.floor(left / 0.9); i * 0.9 < right; i++) { const r = seeded(i + 4000), x = (i + r()) * 0.9; c.save(); c.translate(x, g.level.heightAt(x) - 0.6 - r() * r() * 5); c.rotate(r() * 2 - 1); c.globalAlpha = 0.7; place.buried(pen, r); c.restore(); }
    path(); c.strokeStyle = top; c.lineWidth = 0.42; c.stroke(); path(); c.strokeStyle = '#ffffff30'; c.lineWidth = 0.13; c.stroke();
    if (place.joints) { c.save(); c.translate(0, -0.13); path(); c.lineCap = 'butt'; c.setLineDash([0.05, place.joints[1]]); c.lineDashOffset = this.lie!.along[a + 1]; // counted from the start of the course, not from the edge of the screen
      c.strokeStyle = place.joints[0]; c.lineWidth = 0.18; c.stroke(); c.lineDashOffset = 0; c.restore(); }
    c.restore();
    for (let i = Math.floor(left / 0.7); i * 0.7 < right; i++) { const r = seeded(i + 8000), x = (i + r()) * 0.7; if (r() < 0.45 || Math.abs(g.level.heightAt(x + 0.15) - g.level.heightAt(x - 0.15)) > 0.25) continue; c.save(); c.translate(x, g.level.heightAt(x)); place.edge(rim, r); c.restore(); }
    path(); c.strokeStyle = INK; c.lineWidth = 0.055; c.stroke();
  }

  /** A solid part of a built course: packed earth behind a steel edge. */
  private block(shape: { x: number; y: number }[], [soil, top]: [string, string], place: Place) {
    const { c } = this, path = () => { c.beginPath(); for (const p of shape) c.lineTo(p.x, p.y); c.closePath(); }, xs = shape.map((p) => p.x), ys = shape.map((p) => p.y), left = Math.min(...xs), right = Math.max(...xs), low = Math.min(...ys), high = Math.max(...ys);
    path(); c.save(); c.clip(); c.fillStyle = soil; c.fillRect(left, low, right - left, high - low);
    c.strokeStyle = place.route.post; c.lineWidth = 0.07; c.globalAlpha = 0.55; c.beginPath(); for (let x = Math.floor(left / 2) * 2; x < right; x += 2) { c.moveTo(x, low); c.lineTo(x, high); c.moveTo(x, low); c.lineTo(x + 2, high); } c.stroke(); c.globalAlpha = 1;
    path(); c.strokeStyle = top; c.lineWidth = 0.3; c.stroke(); c.restore(); path(); c.strokeStyle = INK; c.lineWidth = 0.055; c.stroke();
  }

  /** A painted board that shows the way on. One that bends starts upwards and goes round, for a somersault. */
  private arrow({ x, y, angle, bend }: { x: number; y: number; angle: number; bend: number }) {
    const { c } = this, tip = (px: number, py: number, a: number) => { c.save(); c.translate(px, py); c.rotate(a); c.beginPath(); c.moveTo(0.28, 0); c.lineTo(-0.12, 0.27); c.lineTo(-0.12, -0.27); c.closePath(); c.fill(); c.restore(); };
    c.save(); c.translate(x, y); c.fillStyle = '#f6c945'; c.strokeStyle = INK; c.lineWidth = 0.05; c.beginPath(); if (bend) c.arc(0, 0, 0.95, 0, 7); else c.rect(-0.8, -0.42, 1.6, 0.84); if (!bend) c.rotate((angle * Math.PI) / 180);
    if (!bend) { c.beginPath(); c.rect(-0.8, -0.42, 1.6, 0.84); } c.fill(); c.stroke(); c.fillStyle = c.strokeStyle = INK; c.lineWidth = 0.16; c.lineCap = 'butt'; c.beginPath();
    if (bend) { const from = -0.9, to = from + (bend * Math.PI) / 180; c.arc(0, 0, 0.5, from, to); c.stroke(); tip(Math.cos(to) * 0.5, Math.sin(to) * 0.5, to + Math.PI / 2); } else { c.moveTo(-0.55, 0); c.lineTo(0.2, 0); c.stroke(); tip(0.3, 0, 0); }
    c.restore();
  }

  /** A raised way: brick piers in the town, braced poles elsewhere, and a deck with a bright lip so it reads as something to ride on. */
  private route(g: Game, { top }: Route, look: Place['route']) {
    const { c } = this, a = top[0], b = top[top.length - 1], n = Math.max(1, Math.round((b.x - a.x - 1) / 3)), deck = () => { c.beginPath(); for (const p of top) c.lineTo(p.x, p.y); }, pen = new Pen(c);
    const feet = Array.from({ length: n + 1 }, (_, i) => { const x = a.x + 0.5 + ((b.x - a.x - 1) * i) / n; const y = near(top, x) - DECK; return { x, y, foot: g.level.under(x, y - 0.05) }; }).filter((f) => f.y - f.foot > 0.1);
    if (look.brace) feet.forEach((f, i) => { const q = feet[i + 1]; if (!q || q.x - f.x > 4) return; pen.rod(0.045, look.post, f.x, Math.max(f.foot, f.y - 2.2), q.x, q.y); pen.rod(0.045, look.post, f.x, f.y, q.x, Math.max(q.foot, q.y - 2.2)); });
    for (const f of feet) {
      pen.box(f.x - look.width / 2, f.foot - 0.1, look.width, f.y - f.foot + 0.1, look.post);
      if (!look.brace) { for (let y = f.foot + 0.2, k = 0; y < f.y; y += 0.2, k++) { pen.fill(f.x - look.width / 2, y, look.width, 0.02, '#00000040'); pen.fill(f.x + (k % 2 ? 0.08 : -0.1), y - 0.2, 0.02, 0.2, '#00000040'); } pen.box(f.x - look.width * 0.75, f.y - 0.18, look.width * 1.5, 0.18, look.deck); }
    }
    c.save(); c.lineCap = 'butt'; c.translate(0, -DECK / 2);
    deck(); c.strokeStyle = INK; c.lineWidth = DECK + 0.04; c.stroke(); deck(); c.strokeStyle = look.deck; c.lineWidth = DECK - 0.04; c.stroke();
    c.setLineDash([0.04, 0.6]); deck(); c.strokeStyle = '#00000055'; c.stroke(); c.setLineDash([]);
    c.translate(0, DECK / 2 - 0.045); deck(); c.strokeStyle = '#f6c945'; c.lineWidth = 0.05; c.stroke(); c.restore();
  }

  /** Railings, and what sends people back: barriers, plates, gates and hatches. False for anything else. */
  private trick(g: Game, p: Prop, place: Place, dt: number): boolean {
    const { c } = this, { kind, w, h, home } = p, pen = new Pen(c), at = p.body.getPosition(), foot = home.y - h / 2;
    const striped = (x: number, y: number, wide: number, high: number, a: string, b: string) => { const n = Math.max(3, Math.round(high / 0.24)); for (let i = 0; i < n; i++) pen.fill(x - wide / 2, y + (i * high) / n, wide, high / n + 0.005, i % 2 ? b : a); c.lineWidth = 0.035; c.strokeStyle = INK; c.strokeRect(x - wide / 2, y, wide, high); };
    if (kind === 'rail') {
      const n = Math.max(1, Math.round(w / 1.6)), dx = Math.cos(home.a) * (w / 2 - 0.06), dy = Math.sin(home.a) * (w / 2 - 0.06);
      for (let i = 0; i <= n; i++) { const k = (i / n) * 2 - 1, x = home.x + dx * k, y = home.y + dy * k, down = g.level.under(x, y); pen.rod(0.03, '#8e959c', x, y, x, down); pen.box(x - 0.07, down - 0.01, 0.14, 0.035, '#6b6a68'); }
      pen.rod(0.045, w > 1.5 ? '#f2c230' : '#e8594f', home.x - dx, home.y - dy, home.x + dx, home.y + dy); return true;
    }
    if (kind === 'stop') { pen.box(home.x - w / 2 - 0.12, foot, w + 0.24, 0.14, '#6b6a68'); striped(home.x, foot + 0.1, w, h - 0.1, '#d6423f', '#f6ead0'); return true; }
    if (kind === 'plate') { const lit = g.level.live(p) && !p.open; pen.box(home.x - w / 2 - 0.08, foot - 0.05, w + 0.16, 0.08, '#4a4d55'); pen.box(home.x - w / 2, foot, w, p.open ? 0.04 : 0.09, p.open ? '#4fae6a' : lit ? '#f6c945' : '#8b8d92');
      if (lit) { const y = foot + 1.15 + Math.sin(g.level.time * 4) * 0.07; if (p.up) pen.poly('#f6c945', home.x, y + 0.2, home.x + 0.2, y - 0.06, home.x + 0.07, y - 0.06, home.x + 0.07, y - 0.25, home.x - 0.07, y - 0.25, home.x - 0.07, y - 0.06, home.x - 0.2, y - 0.06); else pen.poly('#f6c945', home.x, y - 0.22, home.x + 0.2, y + 0.04, home.x + 0.07, y + 0.04, home.x + 0.07, y + 0.23, home.x - 0.07, y + 0.23, home.x - 0.07, y + 0.04, home.x - 0.2, y + 0.04); }
      return true; }
    if (kind === 'gate') {
      const was = this.lifted.get(p) ?? 0, up = p.open ? Math.min(1, was + dt * 2.5) : Math.max(0, was - dt * 5), top = foot + h * 2 + 0.25; this.lifted.set(p, up);
      pen.box(home.x - 0.19, foot, 0.1, top - foot, '#5d646e'); pen.box(home.x + 0.09, foot, 0.1, top - foot, '#5d646e'); striped(home.x, foot + up * (h + 0.1), w, h, '#d6423f', '#f6ead0'); pen.box(home.x - 0.3, top, 0.6, 0.14, '#4a4d55');
      pen.disc(home.x, top + 0.28, 0.14, p.open ? '#4fae6a' : '#d6423f');
      return true;
    }
    if (kind !== 'hatch') return false;
    c.save(); c.translate(at.x, at.y); c.rotate(p.body.getAngle()); pen.box(-w / 2, -h / 2, w, h, place.route.deck); for (let x = -w / 2 + 0.3; x < w / 2; x += 0.45) pen.fill(x, -h / 2 + 0.02, 0.2, h - 0.04, x % 0.9 < 0.45 ? '#00000030' : '#f6c94566'); pen.fill(-w / 2, h / 2 - 0.05, w, 0.05, '#f6c945'); pen.disc(w / 2 - 0.06, 0, 0.08, '#6b6a68'); c.restore(); return true;
  }

  private prop(g: Game, { kind, body, w, h, home }: Prop, place: Place) {
    const { c } = this, p = body.getPosition();
    if (kind === 'bar') { // the posts stay where they are
      const y = g.level.under(home.x, home.y); c.lineWidth = 0.07; c.strokeStyle = INK; c.beginPath(); c.moveTo(home.x, y); c.lineTo(home.x, home.y + 0.12); c.stroke(); c.lineWidth = 0.035; c.strokeStyle = '#f6ead0'; c.stroke();
    }
    if (kind === 'sign') { // the gallows it hangs from
      const y = g.level.under(home.x + 1, home.y), up = home.y + 0.45; for (const [colour, width] of [[INK, 0.12], ['#8a5a34', 0.06]] as const) { c.strokeStyle = colour; c.lineWidth = width; c.beginPath(); c.moveTo(home.x + 1, y); c.lineTo(home.x + 1, up); c.lineTo(home.x - 0.15, up); c.moveTo(home.x + 1, up - 0.45); c.lineTo(home.x + 0.55, up); c.stroke(); }
    }
    c.save(); c.translate(p.x, p.y); c.rotate(body.getAngle()); c.lineWidth = 0.035; c.strokeStyle = INK;
    const own = kind === 'crate' ? place.crate : kind === 'barrel' ? place.barrel : kind === 'log' ? place.log : undefined;
    if (own) { c.scale(w, h); own(new Pen(c, 0.035 / w), seeded(Math.round(home.x * 50 + home.y * 90))); }
    else if (kind === 'ramp') {
      c.fillStyle = '#a8713c'; c.beginPath(); for (const q of rampOutline(w, h)) c.lineTo(q.x, q.y); c.closePath(); c.fill(); c.stroke();
    } else if (kind === 'sign') {
      c.lineWidth = 0.05; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(0, h / 2 + 0.1); c.stroke(); c.lineWidth = 0.035;
      ['#f6c945', INK, '#f6c945', INK, '#f6c945'].forEach((f, i) => { c.fillStyle = f; c.fillRect(-w / 2, -h / 2 + (i * h) / 5, w, h / 5); }); c.strokeRect(-w / 2, -h / 2, w, h);
    } else if (kind === 'ferry') {
      c.fillStyle = '#d6423f'; c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.fill(); c.stroke(); c.beginPath(); c.moveTo(-w / 2 + 0.2, -h / 2); c.lineTo(-w / 2 + 0.6, -h / 2 - 0.35); c.lineTo(w / 2 - 0.6, -h / 2 - 0.35); c.lineTo(w / 2 - 0.2, -h / 2); c.fillStyle = '#6b6a68'; c.fill(); c.stroke();
    } else if (kind === 'barrel') {
      c.fillStyle = '#3f7fa6'; c.beginPath(); c.arc(0, 0, w / 2, 0, 7); c.fill(); c.stroke(); c.lineWidth = 0.02; c.beginPath(); c.arc(0, 0, w * 0.38, 0, 7); c.stroke(); c.fillStyle = INK; c.beginPath(); c.arc(w * 0.22, 0, w * 0.07, 0, 7); c.fill();
    } else if (kind === 'crate' || kind === 'rotten' || kind === 'plank' || kind === 'bar') {
      c.fillStyle = kind === 'bar' ? '#d6423f' : kind === 'crate' ? '#c98d4e' : kind === 'rotten' ? '#8b8468' : '#a8713c'; c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.fill();
      if (kind === 'crate') { c.lineWidth = 0.02; c.beginPath(); const i = w * 0.36; c.rect(-i, -i, i * 2, i * 2); c.moveTo(-i, -i); c.lineTo(i, i); c.stroke(); c.lineWidth = 0.035; }
      c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.stroke();
    } else {
      c.fillStyle = kind === 'log' ? '#8a5a34' : '#6b6a68'; c.beginPath(); c.arc(0, 0, w / 2, 0, 7); c.fill(); c.stroke();
      if (kind === 'log') { c.fillStyle = '#d9a866'; c.beginPath(); c.arc(0, 0, w * 0.36, 0, 7); c.fill(); c.lineWidth = 0.012; c.beginPath(); c.arc(0, 0, w * 0.2, 0, 7); c.stroke(); }
    }
    c.restore();
  }

  private flag(x: number, y: number, colour: string, n: number) {
    const { c } = this; c.strokeStyle = INK; c.lineWidth = 0.07; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 2.3); c.stroke();
    c.fillStyle = colour; c.lineWidth = 0.035; c.beginPath(); c.moveTo(x, y + 2.35); c.lineTo(x + 1.35, y + 1.95); c.lineTo(x, y + 1.55); c.closePath(); c.fill(); c.stroke();
    c.save(); c.translate(x + 0.36, y + 1.94); c.scale(0.01, -0.01); c.fillStyle = INK; c.font = '800 46px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(n), 0, 0); c.restore();
  }
  private finish(x: number, y: number) {
    const { c } = this, n = 10, s = 0.32; c.strokeStyle = INK; c.lineWidth = 0.09;
    for (const q of [0, n * s]) { c.beginPath(); c.moveTo(x + q, y); c.lineTo(x + q, y + 3.9); c.stroke(); }
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? INK : '#f6ead0'; c.fillRect(x + i * s, y + 3.2 + j * s, s, s); }
    c.lineWidth = 0.035; c.strokeRect(x, y + 3.2, n * s, 2 * s);
  }
}
