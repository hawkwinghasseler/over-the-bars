import type { Level } from '../sim/level';

/** What each course looks like: a skyline, things standing beside the track, what is in the ground, and how raised routes are built. For looks only. */
export type PlaceName = 'town' | 'quarry' | 'scrapyard';
type C = CanvasRenderingContext2D;
type Rand = () => number;
/** Draws one thing at the origin, in metres, y up. */
type Draw = (p: Pen, r: Rand) => void;
interface Thing { width: number; often: number; draw: Draw }
interface Place {
  things: Thing[];
  /** One stretch of the far skyline; units are a fourteenth of the screen height. */
  skyline: { width: number; draw: Draw };
  /** Something small lying in the ground, about half a metre across. */
  buried: Draw;
  /** What grows or lies along the edge of the track. */
  edge: Draw;
  route: { deck: string; post: string; width: number; brace: boolean };
}

export const INK = '#121212';
/** The same numbers for the same seed, so a place looks the same every time. */
export const seeded = (seed: number): Rand => { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick = <T>(r: Rand, ...all: T[]) => all[Math.floor(r() * all.length)];

/** Simple outlined shapes. */
export class Pen {
  constructor(readonly c: C, private outline = 0.03, private ink = INK) {}
  private ends(fill: string | null) { const { c } = this; if (fill) { c.fillStyle = fill; c.fill(); } if (this.outline) { c.lineWidth = this.outline; c.strokeStyle = this.ink; c.stroke(); } }
  box(x: number, y: number, w: number, h: number, fill: string) { this.c.beginPath(); this.c.rect(x, y, w, h); this.ends(fill); }
  /** No outline. */
  fill(x: number, y: number, w: number, h: number, fill: string) { this.c.fillStyle = fill; this.c.fillRect(x, y, w, h); }
  poly(fill: string, ...p: number[]) { const { c } = this; c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.closePath(); this.ends(fill); }
  disc(x: number, y: number, r: number, fill: string) { this.c.beginPath(); this.c.arc(x, y, r, 0, 7); this.ends(fill); }
  rod(width: number, colour: string, ...p: number[]) { const { c } = this, path = () => { c.beginPath(); for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); }; if (this.outline) { path(); c.lineWidth = width + this.outline * 2; c.strokeStyle = this.ink; c.stroke(); } path(); c.lineWidth = width; c.strokeStyle = colour; c.stroke(); }
  wheel(x: number, y: number, r: number, hub = '#a9a8a4') { this.disc(x, y, r, '#33333a'); this.disc(x, y, r * 0.5, hub); }
}

// ---- town
const window_ = (p: Pen, x: number, y: number, lit: boolean, w = 0.8, h = 0.95) => { p.box(x, y, w, h, lit ? '#ffe2a0' : '#8fb0bd'); p.rod(0.02, '#f3ecdc', x + w / 2, y, x + w / 2, y + h); p.rod(0.02, '#f3ecdc', x, y + h * 0.55, x + w, y + h * 0.55); p.box(x - 0.07, y - 0.1, w + 0.14, 0.1, '#f3ecdc'); };
const house: Draw = (p, r) => {
  const wall = pick(r, '#e8c9a4', '#d99f86', '#c9d2c0', '#e6dcc6', '#b9c5d6'), roof = pick(r, '#8a4a42', '#5d6275', '#71503f'), two = r() < 0.6, h = two ? 5 : 3, w = 6.4;
  p.box(w - 1.7, h + 0.4, 0.7, 2, '#a5695a'); p.box(w - 1.62, h + 2.4, 0.22, 0.3, '#c98d6b'); p.box(w - 1.3, h + 2.4, 0.22, 0.3, '#c98d6b');
  p.box(0, -2.5, w, h + 2.5, wall); p.fill(0.03, 0, w - 0.06, 0.45, '#00000018');
  p.poly(roof, -0.35, h, 1.1, h + 1.9, w - 1.1, h + 1.9, w + 0.35, h); for (let y = 0.45; y < 1.8; y += 0.45) p.fill(-0.2 + y * 0.76, h + y, w + 0.4 - y * 1.52, 0.03, '#00000030');
  p.box(0.7, 0, 1.05, 2.15, pick(r, '#b8433d', '#3f6f63', '#3d5a80', '#d9a441')); p.disc(1.55, 1.05, 0.05, '#f6ead0'); p.poly('#f3ecdc', 0.45, 2.3, 1.22, 2.75, 2, 2.3);
  window_(p, 2.6, 0.9, r() < 0.4); window_(p, 4.5, 0.9, r() < 0.4); if (two) for (const x of [0.85, 2.7, 4.5]) window_(p, x, 3.3, r() < 0.4);
  p.rod(0.07, '#6d7079', w - 0.2, 0, w - 0.2, h); if (r() < 0.6) { p.box(4.4, 0.6, 1, 0.22, '#8a5a34'); for (let i = 0; i < 4; i++) p.disc(4.55 + i * 0.23, 0.9, 0.13, pick(r, '#d6423f', '#f0c04a', '#e88fb0')); }
};
const tree: Draw = (p, r) => { const h = 1.5 + r(), g = pick(r, '#6d9a55', '#83a956', '#5a8a63', '#c98a4b'); p.rod(0.26, '#7a5a42', 0, -1, 0, h + 0.6); p.rod(0.12, '#7a5a42', 0, h, 0.6, h + 0.8); for (const [x, y, s] of [[-0.75, 0.6, 0.85], [0.8, 0.7, 0.8], [0, 1.5, 1.05], [0, 0.7, 0.9]]) p.disc(x, h + y, s, g); p.c.globalAlpha = 0.25; for (const [x, y] of [[-0.3, 1.9], [0.7, 1], [-0.8, 0.9]]) { p.c.fillStyle = '#fff'; p.c.beginPath(); p.c.arc(x, h + y, 0.25, 0, 7); p.c.fill(); } p.c.globalAlpha = 1; };
const lamp: Draw = (p) => { p.rod(0.09, '#4c5560', 0, -0.5, 0, 4.1, 0.25, 4.4, 0.9, 4.4); p.box(-0.12, 0, 0.24, 0.7, '#4c5560'); p.poly('#4c5560', 0.65, 4.4, 1.35, 4.4, 1.2, 4.62, 0.8, 4.62); p.c.globalAlpha = 0.25; p.poly('#ffe9a8', 0.7, 4.35, 1.3, 4.35, 1.9, 3, 0.1, 3); p.c.globalAlpha = 1; };
const fence: Draw = (p) => { p.rod(0.07, '#f3ecdc', 0, 0.35, 4, 0.35); p.rod(0.07, '#f3ecdc', 0, 0.75, 4, 0.75); for (let x = 0.15; x < 4; x += 0.33) p.poly('#fbf6ea', x, -1, x, 0.95, x + 0.09, 1.08, x + 0.18, 0.95, x + 0.18, -1); };
const hedge: Draw = (p, r) => { p.box(0, -1, 4, 2.1, '#5f8a4e'); for (let x = 0.3; x < 4; x += 0.55) p.disc(x, 1.05, 0.36, '#5f8a4e'); p.fill(0.03, -0.9, 3.94, 1.95, '#5f8a4e'); for (let i = 0; i < 12; i++) p.fill(r() * 3.7, r() * 1.1, 0.14, 0.05, '#3f6b3c'); };
const car: Draw = (p, r) => { const c = pick(r, '#c8584f', '#4f7ca8', '#e0b64c', '#7fa38a'); p.poly(c, 0.1, 0.45, 0.05, 1, 0.9, 1.1, 1.4, 1.65, 2.9, 1.65, 3.45, 1.08, 4.1, 0.95, 4.15, 0.45); p.poly('#bcd6de', 1.12, 1.12, 1.52, 1.55, 2.08, 1.55, 2.08, 1.12); p.poly('#bcd6de', 2.2, 1.12, 2.2, 1.55, 2.82, 1.55, 3.22, 1.12); p.fill(3.92, 0.72, 0.2, 0.14, '#fff2b8'); p.fill(0.08, 0.75, 0.13, 0.16, '#d6423f'); p.wheel(0.95, 0.42, 0.36); p.wheel(3.2, 0.42, 0.36); };
const bins: Draw = (p, r) => { for (const [x, c] of [[0, '#3f7a57'], [0.75, pick(r, '#3b4a60', '#7a4a3a')]] as const) { p.poly(c, x + 0.06, 0.1, x, 1, x + 0.6, 1, x + 0.54, 0.1); p.box(x - 0.04, 1, 0.68, 0.1, c); p.wheel(x + 0.12, 0.1, 0.1); } };
const washing: Draw = (p, r) => { p.rod(0.08, '#8a6a4c', 0, -0.6, 0, 2.3); p.rod(0.08, '#8a6a4c', 4.6, -0.6, 4.6, 2.3); p.rod(0.015, '#555', 0, 2.2, 2.3, 2.02, 4.6, 2.2); for (let x = 0.5; x < 4; x += 0.95) { const c = pick(r, '#f6ead0', '#d6423f', '#6fa0c0', '#f0c04a'), y = 2.06; if (r() < 0.5) p.poly(c, x, y, x + 0.7, y, x + 0.66, y - 0.85, x + 0.04, y - 0.85); else p.poly(c, x, y, x + 0.62, y, x + 0.8, y - 0.25, x + 0.62, y - 0.36, x + 0.56, y - 0.85, x + 0.06, y - 0.85, x, y - 0.36, x - 0.16, y - 0.25); } };
const post: Draw = (p) => { p.box(0, -0.4, 0.5, 1.55, '#d6423f'); p.box(-0.06, 1.15, 0.62, 0.16, '#d6423f'); p.fill(0.12, 0.85, 0.26, 0.06, INK); p.fill(0, 0.02, 0.5, 0.14, INK); };
const townline: Draw = (p, r) => { let x = 0; const wall = ['#8a7aa3', '#80709a', '#93839f']; while (x < 11) { const w = 1.1 + r() * 0.8, h = 1.1 + r() * 1.5; p.fill(x, -9, w, h + 9, pick(r, ...wall)); p.poly('#675a80', x - 0.08, h, x + w / 2, h + 0.55, x + w + 0.08, h); for (let y = h - 0.45; y > -0.4; y -= 0.5) for (let q = x + 0.18; q < x + w - 0.25; q += 0.4) p.fill(q, y, 0.16, 0.22, r() < 0.4 ? '#ffdf9a' : '#6f628a'); x += w; } if (r() < 0.6) { const c = 2 + r() * 6; p.fill(c, -9, 0.9, 12.2, '#74658f'); p.poly('#5a4e72', c - 0.08, 3.2, c + 0.45, 5.1, c + 0.98, 3.2); p.disc(c + 0.45, 2.7, 0.24, '#ffe9b5'); } };

// ---- quarry
const heap: Draw = (p, r) => { const h = 1.4 + r() * 1.3; p.poly(pick(r, '#b58a62', '#a99a86', '#8f7462'), 0, -1, 0.5, 0.3, 2.2, h * 0.92, 2.7, h, 3.2, h * 0.93, 5, 0.3, 5.5, -1); for (let i = 0; i < 14; i++) { const x = 0.9 + r() * 3.6, y = r() * h * (1 - Math.abs(x - 2.7) / 2.4); p.fill(x, y, 0.1, 0.07, '#00000030'); } };
const boulders: Draw = (p, r) => { p.poly('#9a7058', 0, -0.4, -0.1, 0.5, 0.4, 1, 1, 0.9, 1.35, 0.3, 1.3, -0.4); p.poly('#b0826a', 1.1, -0.4, 1.05, 0.3, 1.5, 0.62, 2, 0.4, 2.1, -0.4); p.rod(0.02, '#6d4c3b', 0.35, 0.8, 0.5, 0.45, 0.35, 0.15); if (r() < 0.5) p.poly('#8a6250', 2.2, -0.4, 2.3, 0.2, 2.6, 0.25, 2.75, -0.4); };
const digger: Draw = (p) => {
  p.rod(0.34, '#e6a92e', 2.5, 1.6, 4.2, 3.7, 5.7, 2.9); p.rod(0.24, '#e6a92e', 5.7, 2.95, 5.4, 1.3); p.poly('#6b6a68', 5.05, 1.35, 5.6, 1.4, 5.65, 0.75, 5.1, 0.55, 4.75, 0.85); p.rod(0.1, '#c9c8c4', 3, 1.5, 3.9, 3);
  p.poly('#e6a92e', 0, 1, 0, 2, 1.3, 2.1, 1.3, 3, 2.7, 3, 3, 1.9, 3, 1); p.poly('#bcd6de', 1.5, 2, 1.5, 2.85, 2.55, 2.85, 2.78, 2); p.fill(0.2, 1.35, 0.8, 0.09, '#6b4f16'); p.fill(0.2, 1.6, 0.8, 0.09, '#6b4f16');
  p.poly('#3c3b3f', 0, 0.1, -0.2, 0.45, 0, 0.85, 3, 0.85, 3.2, 0.45, 3, 0.1); for (let x = 0.25; x < 3; x += 0.5) p.disc(x, 0.46, 0.2, '#8d8c88'); };
const conveyor: Draw = (p) => { for (const [x, h] of [[1.2, 0.95], [4, 2.35], [6.6, 3.65]]) { p.rod(0.1, '#7d7a75', x - 0.5, -1, x, h); p.rod(0.1, '#7d7a75', x + 0.5, -1, x, h); } p.rod(0.32, '#8c8a86', 0, 0.45, 8, 4.45); for (let i = 0; i < 9; i++) p.disc(0.4 + i * 0.85, 0.86 + i * 0.425, 0.17, '#a87f60'); p.wheel(0, 0.45, 0.26); p.wheel(8, 4.45, 0.26); p.poly('#b58a62', 6.9, -1, 8, 1.5, 8.6, 1.5, 9.9, -1); };
const cabin: Draw = (p, r) => { p.box(0, -1.5, 5, 1.6, '#6f625a'); p.box(0, 0.1, 5, 2.4, pick(r, '#7da0ae', '#d8cfae', '#a5b48c')); p.box(-0.1, 2.5, 5.2, 0.14, '#efe7d6'); for (let x = 0.35; x < 5; x += 0.35) p.fill(x, 0.12, 0.02, 2.36, '#00000018'); p.box(0.5, 0.1, 0.95, 1.95, '#e9e2d0'); window_(p, 2, 1.1, true, 1); window_(p, 3.5, 1.1, false, 1); };
const flood: Draw = (p) => { p.rod(0.1, '#8d8c88', -0.4, -0.6, 0, 5.2); p.rod(0.1, '#8d8c88', 0.4, -0.6, 0, 5.2); for (let y = 0.4; y < 4.6; y += 0.9) p.rod(0.04, '#8d8c88', -0.38 + y * 0.075, y, 0.3 - y * 0.06, y + 0.8); p.box(-0.75, 5.2, 1.5, 0.75, '#55565c'); for (const x of [-0.38, 0.38]) p.disc(x, 5.57, 0.25, '#fff3c4'); };
const barrier: Draw = (p) => { for (const x of [0, 1.7, 3.4]) { p.box(x, -0.5, 1.5, 1.3, '#efe7d6'); for (let i = 0; i < 3; i++) p.poly('#d6423f', x + 0.1 + i * 0.5, 0.35, x + 0.3 + i * 0.5, 0.35, x + 0.45 + i * 0.5, 0.7, x + 0.25 + i * 0.5, 0.7); } };
const cart: Draw = (p, r) => { p.rod(0.05, '#6b6a68', -0.5, 0.06, 5, 0.06); for (const x of [0, 2.4]) { p.poly(pick(r, '#a5583f', '#6d7f86'), x, 1.3, x + 0.3, 0.45, x + 1.6, 0.45, x + 1.9, 1.3); p.poly('#a99a86', x + 0.15, 1.3, x + 0.6, 1.65, x + 1.2, 1.7, x + 1.75, 1.3); p.wheel(x + 0.5, 0.3, 0.2); p.wheel(x + 1.4, 0.3, 0.2); } };
const benches: Draw = (p, r) => { // the cut rock face, step above step
  const rock = ['#b3785a', '#a66c50', '#9a6149']; for (let i = 0; i < 3; i++) { const top = 3.6 - i * 1.5, a = r() * 0.4; p.poly(rock[i], 0, top + a, 2, top, 4.5, top + 0.25, 7, top - 0.15, 9, top + 0.2, 11.05, top + 0.1, 11.05, -9, 0, -9); p.fill(0, top - 0.35, 11.05, 0.09, '#d9a37e88'); for (let k = 0; k < 7; k++) p.fill(r() * 10.8, top - 1.4 + r() * 0.5, 0.05, 0.7, '#00000022'); }
  if (r() < 0.6) { const x = 2 + r() * 6; p.rod(0.12, '#6b4a3a', x, 2, x, 6, x - 1.7, 5.6); p.rod(0.12, '#6b4a3a', x, 6, x + 0.8, 5.6); p.rod(0.03, '#6b4a3a', x - 1.6, 5.6, x - 1.6, 4.4); p.fill(x - 1.8, 4.1, 0.4, 0.3, '#6b4a3a'); }
};

// ---- scrapyard
const wreck = (p: Pen, r: Rand, y: number) => { const c = pick(r, '#a8483f', '#4f7486', '#b9913f', '#6f7f5c', '#8b6d86', '#9a9c98'), s = r() * 0.3; p.poly(c, 0.05 + s, y, s, y + 0.45, 0.9 + s, y + 0.6, 1.2 + s, y + 0.86, 2.7 + s, y + 0.82, 3 + s, y + 0.55, 3.9 + s, y + 0.4, 3.85 + s, y); p.poly('#38424a', 1.2 + s, y + 0.55, 1.4 + s, y + 0.76, 2.5 + s, y + 0.73, 2.75 + s, y + 0.52); p.disc(0.85 + s, y + 0.12, 0.19, '#2e2e33'); p.disc(3.05 + s, y + 0.12, 0.19, '#2e2e33'); p.fill(1.9 + s, y + 0.2, 0.5, 0.05, '#7a3f22'); p.fill(0.4 + s, y + 0.3, 0.25, 0.08, '#7a3f22'); };
const stack: Draw = (p, r) => { const n = 2 + Math.floor(r() * 4); for (let i = 0; i < n; i++) wreck(p, r, i * 0.88); };
const tyres: Draw = (p, r) => { const n = 3 + Math.floor(r() * 2); for (let i = 0; i < n; i++) for (let k = 0; k < n - i; k++) p.wheel(0.4 + k * 0.78 + i * 0.39, 0.36 + i * 0.66, 0.38, '#5b5b62'); };
const container: Draw = (p, r) => { const one = (x: number, y: number) => { const c = pick(r, '#3f7f86', '#b4553f', '#c79a3c', '#55698c'); p.box(x, y, 6, 2.5, c); for (let q = x + 0.3; q < x + 6; q += 0.3) p.fill(q, y + 0.12, 0.09, 2.26, '#00000022'); p.fill(x + 0.4, y + 0.25, 0.7, 0.25, '#7a3f2288'); }; one(0, 0); if (r() < 0.55) one(0.7, 2.5); };
const magnet: Draw = (p) => { p.poly('#3c3b3f', 0, 0.05, 0, 0.7, 3, 0.7, 3, 0.05); for (let x = 0.3; x < 3; x += 0.6) p.disc(x, 0.38, 0.2, '#8d8c88'); p.box(0.2, 0.7, 2.4, 1.7, '#d98a2b'); p.box(1.7, 1.1, 0.8, 1, '#bcd6de'); p.rod(0.16, '#d98a2b', 2.2, 2.4, 6, 7.4); p.rod(0.08, '#d98a2b', 1, 2.4, 6, 7.4); for (let i = 1; i < 6; i++) p.rod(0.04, '#d98a2b', 2.2 + i * 0.63, 2.4 + i * 0.83, 1 + i * 0.83, 2.4 + i * 0.83); p.rod(0.03, '#333', 6, 7.4, 6, 4.4); p.poly('#55565c', 5.3, 4.1, 5.5, 4.4, 6.5, 4.4, 6.7, 4.1); p.c.save(); p.c.translate(4.1, 3.1); wreck(p, seeded(5), 0.1); p.c.restore(); };
const tin: Draw = (p, r) => { for (let i = 0; i < 5; i++) { const h = 2 + r() * 0.3, c = pick(r, '#9fa8a4', '#8d9a98', '#a8765a', '#b0b5aa'); p.box(i * 0.95, -1.2, 0.97, h + 1.2, c); for (let q = 0.15; q < 0.95; q += 0.16) p.fill(i * 0.95 + q, -1, 0.05, h + 0.9, '#00000020'); if (r() < 0.5) p.fill(i * 0.95 + 0.1, r() * 1.2, 0.5, 0.3, '#8a4a2a66'); } if (r() < 0.5) { p.box(1.4, 1, 1.9, 0.7, '#f6ead0'); p.fill(1.6, 1.4, 1.5, 0.1, '#d6423f'); p.fill(1.6, 1.15, 1.1, 0.1, INK); } };
const junk: Draw = (p, r) => { p.box(0, -0.2, 0.75, 1.75, '#dfe4e0'); p.rod(0.03, '#6b6a68', 0.6, 0.9, 0.6, 1.3); p.fill(0.02, 1, 0.71, 0.03, INK); p.box(0.95, -0.2, 0.85, 1, '#c9d0cd'); p.disc(1.37, 0.35, 0.26, '#51626b'); p.poly('#7a5a42', 2, -0.2, 2, 0.45, 2.15, 0.9, 2.3, 0.45, 3.6, 0.45, 3.75, 0.7, 3.9, 0.45, 3.9, -0.2); if (r() < 0.6) { p.box(1, 0.8, 0.7, 0.5, '#4a4b52'); p.box(1.07, 0.87, 0.42, 0.36, '#9fc3b8'); } };
const drums: Draw = (p, r) => { for (const [x, y] of [[0, 0], [0.75, 0], [1.5, 0], [0.38, 0.95], [1.13, 0.95]]) { if (y && r() < 0.4) continue; p.box(x, y, 0.66, 0.94, pick(r, '#4f7ca8', '#b4553f', '#5a7d5a', '#c79a3c')); for (const q of [0.3, 0.62]) p.fill(x, y + q, 0.66, 0.05, '#00000040'); } };
const works: Draw = (p, r) => { const a = '#5f8389', b = '#547880', d = '#4a6b73'; p.fill(0, -9, 11.05, 9.9, b); p.fill(0.5, -9, 4, 11, a); for (let i = 0; i < 4; i++) p.poly(d, 5 + i * 1.4, 0.9, 5 + i * 1.4, 1.9, 6.4 + i * 1.4, 0.9); for (let i = 0; i < 6; i++) p.fill(0.8 + i * 0.6, 1.1, 0.35, 0.45, r() < 0.5 ? '#f3dc9a' : d); for (const x of [1.3, 2.6]) { p.fill(x, 2, 0.45, 3.1 + r(), d); p.fill(x - 0.05, 4.6, 0.55, 0.15, '#b9685a'); } if (r() < 0.6) { const x = 7 + r() * 2; p.rod(0.09, d, x, 0, x, 5, x - 2.4, 5, x + 1.3, 5); p.rod(0.04, d, x - 2.3, 5, x, 5.8, x + 1.2, 5); p.rod(0.03, d, x - 2, 5, x - 2, 3.4); } };

const stone = (...colours: string[]): Draw => (p, r) => { const s = 0.12 + r() * 0.22; p.poly(pick(r, ...colours), -s, 0, -s * 0.6, s * 0.7, s * 0.5, s * 0.8, s, s * 0.1, s * 0.4, -s * 0.6, -s * 0.5, -s * 0.5); };
const tuft = (colour: string): Draw => (p, r) => { const h = 0.12 + r() * 0.16; p.rod(0.03, colour, -0.1, 0, -0.16, h * 0.8); p.rod(0.03, colour, 0, 0, 0.02, h * 1.2); p.rod(0.03, colour, 0.1, 0, 0.18, h * 0.8); };

export const PLACES: Record<PlaceName, Place> = {
  town: {
    things: [{ width: 7, often: 5, draw: house }, { width: 2.6, often: 4, draw: tree }, { width: 1.8, often: 2, draw: lamp }, { width: 4.2, often: 2, draw: fence }, { width: 4.3, often: 2, draw: hedge }, { width: 4.6, often: 1.5, draw: car }, { width: 1.7, often: 1.5, draw: bins }, { width: 5, often: 1.2, draw: washing }, { width: 0.9, often: 1, draw: post }],
    skyline: { width: 11, draw: townline }, edge: tuft('#6f9a4e'), route: { deck: '#c4b49a', post: '#a5695a', width: 0.5, brace: false },
    buried: (p, r) => { if (r() < 0.25) { p.rod(0.22, '#7d8a8f', -0.7, 0, 0.7, 0); p.box(-0.1, -0.16, 0.2, 0.32, '#7d8a8f'); } else if (r() < 0.5) p.box(-0.2, -0.09, 0.4, 0.18, '#8a5a4e'); else stone('#5a5268', '#4d465a')(p, r); },
  },
  quarry: {
    things: [{ width: 5.7, often: 3, draw: heap }, { width: 3, often: 3, draw: boulders }, { width: 6.2, often: 1.4, draw: digger }, { width: 10.2, often: 1.2, draw: conveyor }, { width: 5.4, often: 1.2, draw: cabin }, { width: 1.8, often: 1.6, draw: flood }, { width: 5.1, often: 1.4, draw: barrier }, { width: 5.2, often: 1.4, draw: cart }],
    skyline: { width: 11, draw: benches }, buried: stone('#6d5147', '#7b5d50', '#5b433b'), edge: (p, r) => { const s = 0.05 + r() * 0.07; p.poly('#c08a5a', -s, 0, -s * 0.5, s, s * 0.6, s * 0.9, s, 0); }, route: { deck: '#8c8a86', post: '#d9a02b', width: 0.14, brace: true },
  },
  scrapyard: {
    things: [{ width: 4.6, often: 4, draw: stack }, { width: 3.6, often: 2, draw: tyres }, { width: 7, often: 1.6, draw: container }, { width: 8.4, often: 0.9, draw: magnet }, { width: 5, often: 2.4, draw: tin }, { width: 4.3, often: 1.6, draw: junk }, { width: 2.6, often: 1.6, draw: drums }],
    skyline: { width: 11, draw: works }, edge: tuft('#7f9a52'), route: { deck: '#9a6a4a', post: '#7d8a8f', width: 0.12, brace: true },
    buried: (p, r) => { const k = r(); if (k < 0.25) p.wheel(0, 0, 0.3, '#46525a'); else if (k < 0.45) p.box(-0.12, -0.2, 0.24, 0.36, '#8a9a9c'); else if (k < 0.6) p.rod(0.07, '#8a6a52', -0.35, -0.1, 0.1, 0.1, 0.35, 0); else stone('#46545b', '#3b484f')(p, r); },
  },
};

export interface Standing { x: number; y: number; seed: number; width: number; draw: Draw }
/** Chooses what stands beside the track. It keeps clear of holes and steep ground, and nothing stands behind the finish. */
export function dress(level: Level, place: Place): Standing[] {
  const r = seeded(7), out: Standing[] = [], last = level.points[level.points.length - 1].x, sum = place.things.reduce((a, t) => a + t.often, 0); let x = -6, before: Thing | null = null;
  while (x < last - 4) {
    let k = r() * sum, thing = place.things[0]; for (const t of place.things) { if ((k -= t.often) < 0) { thing = t; break; } }
    if (thing === before) thing = place.things[Math.floor(r() * place.things.length)];
    const heights = Array.from({ length: 9 }, (_, i) => level.heightAt(x + (thing.width * i) / 8)), low = Math.min(...heights), high = Math.max(...heights);
    const clear = !level.checkpoints.some((c) => c > x - 1.2 && c < x + thing.width * 0.6) && !(level.finish > x - 4 && level.finish < x + thing.width);
    if (high - low < 1.3 && clear) { out.push({ x, y: low, seed: out.length + 11, width: thing.width, draw: thing.draw }); before = thing; x += thing.width + r() * 2.2; } else x += 1;
  }
  return out;
}
