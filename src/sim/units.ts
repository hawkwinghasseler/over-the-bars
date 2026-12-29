/** Drawings are measured in art units, y up. The simulation runs in metres. */
export const ART = 800;
export const DEG = Math.PI / 180;
export type P = readonly [number, number];
export const m = (p: P): { x: number; y: number } => ({ x: p[0] / ART, y: p[1] / ART });
export const rot = (p: P, a: number): [number, number] => [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)];
export const add = (a: P, b: P): [number, number] => [a[0] + b[0], a[1] + b[1]];
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Wraps an angle to -pi..pi. */
export const wrap = (a: number) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI));
