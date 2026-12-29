import type { Game } from '../sim/game';
import { type Prop, rampOutline } from '../sim/level';

const INK = '#121212';
export interface Camera { x: number; y: number; zoom: number }
interface Puff { x: number; y: number; vx: number; vy: number; age: number; life: number; size: number }
interface Splinter { x: number; y: number; vx: number; vy: number; a: number; spin: number; w: number; age: number }

/** Everything except the rider and vehicle: sky, hills, ground, props, flags and dust. */
export class Scenery {
  private dust: Puff[] = [];
  private splinters: Splinter[] = [];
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
    this.hills(w, h, cam, 0.12, h * 0.5, s.hills[0], 1.7); this.hills(w, h, cam, 0.3, h * 0.64, s.hills[1], 4.1);
    c.setTransform(cam.zoom, 0, 0, -cam.zoom, w / 2 - cam.x * cam.zoom, h / 2 + cam.y * cam.zoom);
    c.lineJoin = 'round'; c.lineCap = 'round';
    const left = cam.x - w / 2 / cam.zoom - 2, right = cam.x + w / 2 / cam.zoom + 2, seen = (x: number) => x > left && x < right;
    g.level.checkpoints.slice(1).forEach((x, i) => seen(x) && this.flag(x, g.level.heightAt(x), g.checkpoint > i ? '#3f9a5f' : '#f6ead0'));
    if (seen(g.level.finish)) this.finish(g.level.finish, g.level.heightAt(g.level.finish));
    this.ground(g, left, right, cam.y - h / cam.zoom, s.ground);
    for (const p of g.level.props) if (p.body.isActive() && seen(p.body.getPosition().x)) this.prop(g, p, s.ground[1]);
    this.splinters = this.splinters.filter((p) => (p.age += dt) < 1.6);
    for (const p of this.splinters) {
      p.vy -= 9.8 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.spin * dt;
      const floor = g.level.heightAt(p.x) + 0.04; if (p.y < floor && p.y > floor - 0.5) { p.y = floor; p.vy *= -0.3; p.vx *= 0.7; p.spin *= 0.5; }
      c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.fillStyle = '#c98d4e'; c.strokeStyle = INK; c.lineWidth = 0.022; c.beginPath(); c.rect(-p.w / 2, -0.035, p.w, 0.07); c.fill(); c.stroke(); c.restore();
    }
    this.dust = this.dust.filter((d) => (d.age += dt) < d.life);
    for (const d of this.dust) { d.x += d.vx * dt; d.y += d.vy * dt; c.globalAlpha = 0.5 * (1 - d.age / d.life); c.fillStyle = s.ground[1]; c.beginPath(); c.arc(d.x, d.y, d.size * (1 + d.age * 1.5), 0, 7); c.fill(); }
    c.globalAlpha = 1;
  }

  private hills(w: number, h: number, cam: Camera, depth: number, base: number, colour: string, seed: number) {
    const { c } = this, shift = cam.x * cam.zoom * depth;
    c.fillStyle = colour; c.beginPath(); c.moveTo(0, h);
    for (let x = 0; x <= w + 24; x += 24) { const u = ((x + shift) / h) * 2; c.lineTo(x, base + cam.y * cam.zoom * depth * 0.3 - h * (0.07 * Math.sin(u * 1.3 + seed) + 0.05 * Math.sin(u * 2.9 + seed * 2) + 0.02 * Math.sin(u * 7.1))); }
    c.lineTo(w + 24, h); c.fill();
  }

  private ground(g: Game, left: number, right: number, floor: number, [soil, top]: [string, string]) {
    const { c } = this, pts = g.level.points.slice(1, -1);
    let a = pts.findIndex((p) => p.x > left) - 2, b = pts.findIndex((p) => p.x > right) + 1;
    a = Math.max(0, a); if (b <= 0) b = pts.length;
    const part = pts.slice(a, b), path = () => { c.beginPath(); part.forEach((p, i) => (i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y))); };
    path(); c.lineTo(part[part.length - 1].x, floor); c.lineTo(part[0].x, floor); c.closePath(); c.save(); c.clip();
    c.fillStyle = soil; c.fillRect(left - 60, floor - 1, right - left + 120, 200);
    path(); c.strokeStyle = top; c.lineWidth = 0.42; c.stroke(); c.restore();
    path(); c.strokeStyle = INK; c.lineWidth = 0.055; c.stroke();
  }

  private prop(g: Game, { kind, body, w, h, home }: Prop, _top: string) {
    const { c } = this, p = body.getPosition();
    if (kind === 'bar') { // the posts stay where they are
      const y = g.level.heightAt(home.x); c.lineWidth = 0.07; c.strokeStyle = INK; c.beginPath(); c.moveTo(home.x, y); c.lineTo(home.x, home.y + 0.12); c.stroke(); c.lineWidth = 0.035; c.strokeStyle = '#f6ead0'; c.stroke();
    }
    c.save(); c.translate(p.x, p.y); c.rotate(body.getAngle()); c.lineWidth = 0.035; c.strokeStyle = INK;
    if (kind === 'ramp') {
      c.fillStyle = '#a8713c'; c.beginPath(); for (const q of rampOutline(w, h)) c.lineTo(q.x, q.y); c.closePath(); c.fill(); c.stroke();
    } else if (kind === 'crate' || kind === 'plank' || kind === 'bar') {
      c.fillStyle = kind === 'bar' ? '#d6423f' : kind === 'crate' ? '#c98d4e' : '#a8713c'; c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.fill();
      if (kind === 'crate') { c.lineWidth = 0.02; c.beginPath(); const i = w * 0.36; c.rect(-i, -i, i * 2, i * 2); c.moveTo(-i, -i); c.lineTo(i, i); c.stroke(); c.lineWidth = 0.035; }
      c.beginPath(); c.rect(-w / 2, -h / 2, w, h); c.stroke();
    } else {
      c.fillStyle = kind === 'log' ? '#8a5a34' : '#6b6a68'; c.beginPath(); c.arc(0, 0, w / 2, 0, 7); c.fill(); c.stroke();
      if (kind === 'log') { c.fillStyle = '#d9a866'; c.beginPath(); c.arc(0, 0, w * 0.36, 0, 7); c.fill(); c.lineWidth = 0.012; c.beginPath(); c.arc(0, 0, w * 0.2, 0, 7); c.stroke(); }
    }
    c.restore();
  }

  private flag(x: number, y: number, colour: string) {
    const { c } = this; c.strokeStyle = INK; c.lineWidth = 0.07; c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + 2.3); c.stroke();
    c.fillStyle = colour; c.lineWidth = 0.035; c.beginPath(); c.moveTo(x, y + 2.3); c.lineTo(x + 0.95, y + 2); c.lineTo(x, y + 1.7); c.closePath(); c.fill(); c.stroke();
  }
  private finish(x: number, y: number) {
    const { c } = this, n = 10, s = 0.32; c.strokeStyle = INK; c.lineWidth = 0.09;
    for (const q of [0, n * s]) { c.beginPath(); c.moveTo(x + q, y); c.lineTo(x + q, y + 3.9); c.stroke(); }
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? INK : '#f6ead0'; c.fillRect(x + i * s, y + 3.2 + j * s, s, s); }
    c.lineWidth = 0.035; c.strokeRect(x, y + 3.2, n * s, 2 * s);
  }
}
