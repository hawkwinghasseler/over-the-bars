type C = CanvasRenderingContext2D;
export type Rand = () => number;
/** Draws one thing at the origin, in metres, y up. */
export type Draw = (p: Pen, r: Rand) => void;
/** Something that stands beside the track: how much room it takes, and how common it is. */
export interface Thing { width: number; often: number; draw: Draw }
/** What a course looks like. For looks only. */
export interface Place {
  things: Thing[];
  /** One stretch of the far skyline; units are a fourteenth of the screen height. */
  skyline: { width: number; draw: Draw };
  /** Something small lying in the ground, about half a metre across. */
  buried: Draw;
  /** What grows or lies along the edge of the track. */
  edge: Draw;
  route: { deck: string; post: string; width: number; brace: boolean };
  /** Joints along the surface, like kerb stones: the colour, and metres between them. */
  joints?: [string, number];
  /** No sun, clouds or hills. */
  indoors?: boolean;
  /** What crates, barrels and logs look like here, drawn one unit across. */
  crate?: Draw; barrel?: Draw; log?: Draw;
}

export const INK = '#121212';
/** The same numbers for the same seed, so a place looks the same every time. */
export const seeded = (seed: number): Rand => { let a = (seed * 2654435761) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
export const pick = <T>(r: Rand, ...all: T[]) => all[Math.floor(r() * all.length)];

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
  /** Letters, starting at x, standing on y. */
  text(s: string, x: number, y: number, size: number, colour: string) { const { c } = this; c.save(); c.translate(x, y); c.scale(size, -size); c.font = '900 1px "Segoe UI", system-ui, sans-serif'; c.fillStyle = colour; c.fillText(s, 0, 0); c.restore(); }
  /** Something see-through. */
  faint(alpha: number, f: () => void) { const { c } = this, was = c.globalAlpha; c.globalAlpha = was * alpha; f(); c.globalAlpha = was; }
  wheel(x: number, y: number, r: number, hub = '#a9a8a4') { this.disc(x, y, r, '#33333a'); this.disc(x, y, r * 0.5, hub); }
}

export const stone = (...colours: string[]): Draw => (p, r) => { const s = 0.12 + r() * 0.22; p.poly(pick(r, ...colours), -s, 0, -s * 0.6, s * 0.7, s * 0.5, s * 0.8, s, s * 0.1, s * 0.4, -s * 0.6, -s * 0.5, -s * 0.5); };
export const tuft = (colour: string): Draw => (p, r) => { const h = 0.12 + r() * 0.16; p.rod(0.03, colour, -0.1, 0, -0.16, h * 0.8); p.rod(0.03, colour, 0, 0, 0.02, h * 1.2); p.rod(0.03, colour, 0.1, 0, 0.18, h * 0.8); };
