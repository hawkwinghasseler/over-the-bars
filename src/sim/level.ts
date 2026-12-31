import { type Body, type Contact, BoxShape, ChainShape, CircleShape, PolygonShape, RevoluteJoint, type World } from 'planck';
import { HIT } from './types';
import { clamp } from './units';
import { setMass } from './vehicle';

/**
 * A level is a list of pieces laid end to end from left to right, in metres.
 * Ground: flat, slope, hill, kicker (a ramp that ends in a drop), pit, steps, bumps.
 * On the ground at the current spot: crates, barrels (loose, they roll), seesaw, log, hurdle (a loose bar at this height: jump it or knock it off), sign (hangs down to this height: duck), checkpoint, finish.
 * Across a pit of their own: bridge, rotten (planks that drop soon after they are touched), ferry (length, platform width, seconds there and back).
 * rail (length, height, rise): a railing. Anything low rolls under it while its rider jumps over; boards can land on it and slide along.
 * To send people back a little: stop (a barrier this high), plate (step on it to open the gates of its stretch and let the hatch down. With numbers they count in that order only, and the last one opens things; an "up" plate lifts the hatch again), gate (a barrier that opens), hatch (a floor this long, hinged at its far end, that swings down this far to make a ramp going back). A hatch, like a route, does not move the current spot on.
 * route: a second way, raised on posts. It starts so far ahead and so high above here, and is laid from ground pieces of its own; the ground carries on underneath.
 */
export type Piece =
  | ['flat', number] | ['slope', number, number] | ['grade', number, number] | ['hill', number, number] | ['kicker', number, number] | ['quarter', number, number]
  | ['pit', number, number] | ['steps', number, number, number] | ['bumps', number, number, number]
  | ['crates', number, number, number] | ['seesaw', number] | ['bridge', number, number] | ['log', number] | ['hurdle', number]
  | ['barrels', number, number] | ['sign', number] | ['rotten', number, number] | ['ferry', number, number, number]
  | ['rail', number, number, number] | ['stop', number] | ['plate'] | ['plate', number | 'up'] | ['gate', number] | ['hatch', number, number]
  | ['route', number, number, Piece[]] | ['checkpoint'] | ['finish'];
/**
 * Parts of a course that is built rather than laid: each is put at a place of its own, in metres, so the way through can climb, double back and pass over itself.
 * deck (x, y, pieces): a thin floor laid from ground pieces. block: a solid shape. curl (x, y, radius, from, to): the inside of a curved wall round a centre, in degrees, 0 to the right and 90 up.
 * mark (x, y): the next checkpoint, a place to stand; they have to be reached in order, and the last one is the finish. arrow (x, y, degrees, bend): a painted sign for the way on; one that bends goes round that many degrees, for a somersault.
 */
export type Part = ['deck', number, number, Piece[]] | ['block', [number, number][]] | ['curl', number, number, number, number, number] | ['mark', number, number] | ['arrow', number, number, number] | ['arrow', number, number, number, number];
/** Only a rider's trigger, not a real touch. */
const felt = (c: Contact) => [c.getFixtureA(), c.getFixtureB()].some((f) => f.isSensor() && f.getFilterCategoryBits() === HIT.rider);
/** How near counts as having reached a mark, metres. */
const REACH = 1.3;
export interface LevelSpec { /** Free-standing parts, over the ground made by `pieces`. */ build?: Part[]; /** Roughly how a rider goes through a built course. */ line?: [number, number][]; name: string; blurb: string; /** What it looks like: a name from src/view/places.ts or venues.ts. */ place?: string; sky: [string, string]; hills: [string, string]; ground: [string, string]; pieces: Piece[] }

/** `used`: someone has been on it since the last start. */
export interface Route { top: { x: number; y: number }[]; body: Body; used: boolean }
/** `since`: seconds since a rotten plank was first touched. */
export interface Prop { since?: number; /** A plate that has been stepped on, a gate that is out of the way, or a hatch let down. */ open?: boolean; /** A plate that lifts the hatch. */ up?: boolean; /** A plate's place in the order. */ turn?: number; /** How far a hatch swings, radians. */ drop?: number; kind: 'rail' | 'stop' | 'plate' | 'gate' | 'hatch' | 'barrel' | 'sign' | 'rotten' | 'ferry' | 'bar' | 'crate' | 'plank' | 'ramp' | 'log' | 'pivot'; body: Body; w: number; h: number; home: { x: number; y: number; a: number } }
export const START = 6;
/** How thick a raised route is, and how long a rotten plank holds. */
export const DECK = 0.16, CURL = 0.22, ROTTEN = 0.3;
/** How fast a hatch swings, radians a second. */
const SWING = 0.7;
const near = (points: { x: number; y: number }[], x: number, below: number) => {
  let best = -Infinity, lo = 0, hi = points.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (points[mid].x < x) lo = mid + 1; else hi = mid; } // the first point at or past x
  for (let i = Math.max(1, lo); i < points.length && points[i - 1].x <= x; i++) {
    const a = points[i - 1], b = points[i];
    if (a.x <= x && x <= b.x && b.x > a.x) { const y = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x); if (y <= below) best = Math.max(best, y); }
  }
  return best;
};
/** A seesaw's plank: thin at the ends, so small wheels can roll on. */
export const rampOutline = (w: number, h: number) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, -h / 2 + 0.015], [w / 2 - 0.7, h / 2], [-w / 2 + 0.7, h / 2], [-w / 2, -h / 2 + 0.015]].map(([x, y]) => ({ x, y }));

export class Level {
  readonly points: { x: number; y: number }[] = [{ x: -8, y: 5 }, { x: -8, y: 0 }];
  readonly checkpoints: number[] = [START];
  readonly props: Prop[] = [];
  readonly routes: Route[] = [];
  /** Solid shapes of a built course, and its signs. */
  readonly blocks: { x: number; y: number }[][] = [];
  readonly arrows: { x: number; y: number; angle: number; bend: number }[] = [];
  /** The marks of a built course, first the start. Empty on one that is laid from left to right. */
  readonly marks: { x: number; y: number }[] = [];
  readonly ferries: { prop: Prop; from: number; to: number; period: number }[] = [];
  time = 0;
  finish = Infinity;
  readonly bottom: number;
  readonly ground: Body;

  constructor(private world: World, readonly spec: LevelSpec) {
    this.points.push({ x: 0, y: 0 });
    const later: (() => void)[] = [], end = this.lay(spec.pieces, 0, 0, this.points, later);
    this.points.push({ x: end.x + 25, y: end.y }, { x: end.x + 25, y: end.y + 12 });
    this.bottom = Math.min(...this.points.map((q) => q.y));
    this.ground = world.createBody();
    this.ground.createFixture({ shape: new ChainShape(this.points, false), friction: 0.95, filterCategoryBits: HIT.ground });
    for (const f of later) f(); this.build(spec.build ?? []);
  }

  private build(parts: Part[]) {
    const solid = (shape: { x: number; y: number }[]) => { this.blocks.push(shape); this.world.createBody().createFixture({ shape: new ChainShape(shape, true), friction: 0.95, filterCategoryBits: HIT.ground }); };
    for (const p of parts) switch (p[0]) {
      case 'deck': this.route(p[3], p[1], p[2]); break;
      case 'block': solid(p[1].map(([x, y]) => ({ x, y }))); break;
      case 'curl': { const [, x, y, r, from, to] = p, n = Math.max(4, Math.ceil(Math.abs(to - from) / 8)), arc = (q: number) => Array.from({ length: n + 1 }, (_, i) => { const a = ((from + ((to - from) * i) / n) * Math.PI) / 180; return { x: x + Math.cos(a) * q, y: y + Math.sin(a) * q }; }); solid([...arc(r), ...arc(r + CURL).reverse()]); break; }
      case 'mark': this.marks.push({ x: p[1], y: p[2] }); break;
      case 'arrow': this.arrows.push({ x: p[1], y: p[2], angle: p[3], bend: p[4] ?? 0 }); break;
    }
    if (this.marks.length) { this.checkpoints.splice(0, Infinity, ...this.marks.slice(0, -1).map((m) => m.x)); this.finish = this.marks[this.marks.length - 1].x; }
  }
  /** Whether someone at p has reached the next checkpoint after `from`, or the finish. */
  reached(from: number, p: { x: number; y: number }): 'checkpoint' | 'finish' | null {
    if (this.marks.length) { const m = this.marks[from + 1]; return m && Math.abs(m.x - p.x) < REACH && p.y > m.y - 0.3 && p.y < m.y + 2.2 ? (from + 2 === this.marks.length ? 'finish' : 'checkpoint') : null; }
    return p.x > this.checkpoints[from + 1] ? 'checkpoint' : p.x > this.finish ? 'finish' : null;
  }
  /** The floor to start from at x, for this checkpoint. */
  floor(checkpoint: number, x: number) { const m = this.marks[checkpoint]; return m ? this.under(x, m.y + 0.6) : this.heightAt(x); }

  /** Lays pieces end to end from a spot, adding to `points`. Things that stand on them go in `later`, for when the ground exists. */
  private lay(pieces: Piece[], x: number, y: number, points: { x: number; y: number }[], later: (() => void)[]) {
    const to = (nx: number, ny: number) => { points.push({ x: (x = nx), y: (y = ny) }); };
    const hole = (len: number) => { to(x + 0.1, y - 6); to(x + len - 0.2, y); to(x + 0.1, y + 6); };
    const curve = (len: number, f: (t: number) => number) => { const x0 = x, y0 = y, n = Math.max(6, Math.ceil(len / 0.4)); for (let i = 1; i <= n; i++) to(x0 + (len * i) / n, y0 + f(i / n)); };
    for (const p of pieces) {
      const at = { x, y };
      switch (p[0]) {
        case 'flat': to(x + p[1], y); break;
        case 'grade': to(x + p[1], y + p[2]); break;
        case 'slope': curve(p[1], (t) => p[2] * t * t * (3 - 2 * t)); break;
        case 'hill': curve(p[1], (t) => p[2] * Math.sin(Math.PI * t) ** 2); break;
        case 'kicker': curve(p[1], (t) => p[2] * t * t); to(x + 0.05, y - p[2]); break;
        case 'quarter': curve(p[1], (t) => p[2] * (p[2] < 0 ? 1 - (1 - t) ** 2 : t * t)); break;
        case 'pit': to(x + 0.1, y - p[2]); to(x + p[1] - 0.2, y); to(x + 0.1, y + p[2]); break;
        case 'steps': for (let i = 0; i < p[1]; i++) { to(x + 0.02, y + p[3]); to(x + p[2], y); } break;
        case 'bumps': for (let i = 0; i < p[1]; i++) curve(p[2], (t) => p[3] * Math.sin(Math.PI * t) ** 2); break;
        case 'crates': later.push(() => { for (let c = 0; c < p[1]; c++) for (let r = 0; r < p[2]; r++) this.add('crate', at.x + (c + 0.5) * p[3] * 1.02, at.y + (r + 0.5) * p[3], p[3], p[3], 14); }); break;
        case 'barrels': later.push(() => { for (let c = 0; c < p[1]; c++) this.add('barrel', at.x + c * p[2] * 2.05, at.y + p[2], p[2] * 2, p[2] * 2, 25); }); break;
        case 'sign': later.push(() => { const b = this.add('sign', at.x, at.y + p[1] + 0.35, 0.08, 0.7, 330); this.hinge(this.ground, b, at.x, at.y + p[1] + 0.8); }); break;
        case 'rotten': later.push(() => { const w = p[1] / p[2]; for (let i = 0; i < p[2]; i++) this.add('rotten', at.x + (i + 0.5) * w, at.y - 0.06, w - 0.02, 0.12, 0); }); hole(p[1]); break;
        case 'ferry': later.push(() => { this.add('ferry', at.x + p[2] / 2 + 0.1, at.y - 0.07, p[2], 0.14, 0, true); const prop = this.props[this.props.length - 1]; this.ferries.push({ prop, from: prop.home.x, to: at.x + p[1] - p[2] / 2 - 0.1, period: p[3] }); }); hole(p[1]); break;
        case 'route': later.push(() => this.route(p[3], at.x + p[1], at.y + p[2])); break;
        case 'log': later.push(() => this.add('log', at.x, at.y + p[1] * 0.4, p[1] * 2, p[1] * 2, 0)); break;
        case 'hurdle': later.push(() => { const b = this.add('bar', at.x, at.y + p[1], 0.07, 0.07, 300); b.setGravityScale(0); b.setAwake(false); }); break;
        case 'rail': later.push(() => this.rail(at.x, at.y + p[2], p[1], p[3])); break;
        case 'stop': later.push(() => this.add('stop', at.x, at.y + p[1] / 2, 0.24, p[1], 0)); break;
        case 'gate': later.push(() => { this.add('gate', at.x, at.y + p[1] / 2, 0.2, p[1], 0); }); break;
        case 'hatch': later.push(() => { this.add('hatch', at.x + p[1] / 2, at.y - DECK / 2, p[1], DECK, 0, true); this.last.drop = Math.asin(p[2] / p[1]); }); break;
        case 'plate': later.push(() => { this.add('plate', at.x, at.y + 0.05, 0.7, 0.1, 0); this.last.up = p[1] === 'up'; this.last.turn = typeof p[1] === 'number' ? p[1] : 1; }); break;
        case 'seesaw': later.push(() => this.seesaw(at.x + p[1] / 2, at.y, p[1])); to(x + p[1], y); break;
        case 'bridge': later.push(() => this.bridge(at.x, at.y, p[1], p[2])); hole(p[1]); break;
        case 'checkpoint': this.checkpoints.push(x); break;
        case 'finish': this.finish = x; break;
      }
    }
    return { x, y };
  }
  private route(pieces: Piece[], x: number, y: number) {
    const top = [{ x, y }], later: (() => void)[] = []; this.lay(pieces, x, y, top, later);
    const body = this.world.createBody(), n = top.length - 1, under = top.map((p, i) => ({ x: p.x + (i === 0 ? 0.35 : i === n ? -0.35 : 0), y: p.y - DECK })).filter((p) => p.x >= x + 0.35 && p.x <= top[n].x - 0.35);
    body.createFixture({ shape: new ChainShape([...top, ...under.reverse()], true), friction: 0.95, filterCategoryBits: HIT.ground });
    this.routes.push({ top, body, used: false }); for (const f of later) f();
  }

  /** Before each physics step: move the ferries, drop what is rotten, note who took the high road. */
  step(dt: number) {
    this.time += dt;
    for (const { prop, from, to, period } of this.ferries) { const x = (from + to) / 2 - ((to - from) / 2) * Math.cos((this.time * 2 * Math.PI) / period); prop.body.setLinearVelocity({ x: (x - prop.body.getPosition().x) / dt, y: 0 }); }
    const touched = (b: Body) => { for (let c = b.getContactList(); c; c = c.next ?? null) if (c.contact.isTouching() && !felt(c.contact) && c.other?.isDynamic()) return true; return false; };
    for (const p of this.props) if (p.kind === 'plate' && !p.open && this.live(p) && touched(p.body)) { p.open = true; if (p.up) this.nearby(p.home.x, (q) => { if (q.kind === 'hatch') q.open = false; }); else { let left = 0; this.nearby(p.home.x, (q) => { if (q.kind === 'plate' && !q.up && !q.open) left++; }); if (!left) this.unlock(p.home.x); } }
    for (const p of this.props) if (p.kind === 'hatch') { // swings on its far end
      const to = p.open ? p.drop! : 0, was = p.body.getAngle(), a = was + clamp(to - was, -SWING * dt, SWING * dt), x = p.home.x + p.w / 2, at = p.body.getPosition();
      p.body.setLinearVelocity({ x: (x - (Math.cos(a) * p.w) / 2 - at.x) / dt, y: (p.home.y - (Math.sin(a) * p.w) / 2 - at.y) / dt }); p.body.setAngularVelocity((a - was) / dt);
    }
    for (const p of this.props) if (p.kind === 'rotten' && !p.body.isDynamic()) { if (p.since !== undefined) p.since += dt; else if (touched(p.body)) p.since = 0; if (p.since! > ROTTEN) { p.body.setDynamic(); setMass(p.body, 12); } }
    for (const r of this.routes) for (let c = r.body.getContactList(); c && !r.used; c = c.next ?? null) r.used = c.contact.isTouching() && [c.contact.getFixtureA(), c.contact.getFixtureB()].some((f) => f.getFilterCategoryBits() === HIT.vehicle);
  }

  /** Highest ground at x, not counting raised routes. */
  heightAt(x: number) { return near(this.points, x, Infinity); }
  /** What someone at this height would come down on at x: ground, a raised route or a block. */
  under(x: number, y: number) {
    let best = Math.max(near(this.points, x, Infinity), ...this.routes.map((r) => near(r.top, x, y)));
    for (const s of this.blocks) for (let i = 0; i < s.length; i++) { const a = s[i], b = s[(i + 1) % s.length]; if (a.x !== b.x && (a.x - x) * (b.x - x) <= 0) { const h = a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x); if (h <= y && h > best) best = h; } }
    return best;
  }

  /** Opens the gates and lets down the hatch between the checkpoints either side of x. */
  private unlock(x: number) { this.nearby(x, (p) => { if (p.kind === 'gate' || p.kind === 'hatch') { p.open = true; if (p.kind === 'gate') p.body.setActive(false); } }); }
  /** Whether it is this plate's turn: the others of its stretch with a lower number have been stepped on, or, for one that lifts a hatch, the hatch is down. */
  live(plate: Prop) { let first = !plate.up; if (plate.up) this.nearby(plate.home.x, (p) => { if (p.kind === 'hatch' && p.open) first = true; }); else this.nearby(plate.home.x, (p) => { if (p.kind === 'plate' && !p.up && !p.open && p.turn! < plate.turn!) first = false; }); return first; }
  private nearby(x: number, act: (p: Prop) => void) {
    const from = Math.max(-Infinity, ...this.checkpoints.filter((c) => c <= x)), to = Math.min(this.finish, ...this.checkpoints.filter((c) => c > x));
    for (const p of this.props) if (p.home.x >= from && p.home.x <= to) act(p);
  }

  /** Takes a smashed crate out of play until the next attempt. */
  smash(crate: Prop) { crate.body.setActive(false); }

  /** Puts crates, planks and logs back where they started. */
  reset() {
    this.time = 0; for (const r of this.routes) r.used = false;
    for (const p of this.props) { const { kind, body, home } = p; p.open = false; if (kind === 'rotten') { body.setStatic(); p.since = undefined; } body.setActive(true); body.setTransform(home, home.a); body.setLinearVelocity({ x: 0, y: 0 }); body.setAngularVelocity(0); body.setAwake(kind !== 'bar'); if (kind === 'bar') body.setGravityScale(0); }
  }

  private add(kind: Prop['kind'], x: number, y: number, w: number, h: number, density: number, moving = false) {
    const body = moving ? this.world.createKinematicBody({ position: { x, y } }) : density ? this.world.createDynamicBody({ position: { x, y } }) : this.world.createBody({ position: { x, y } });
    body.createFixture({ shape: kind === 'log' || kind === 'pivot' || kind === 'barrel' ? new CircleShape(w / 2) : kind === 'ramp' ? new PolygonShape(rampOutline(w, h)) : new BoxShape(w / 2, h / 2), density: 1, friction: kind === 'rail' ? 0.02 : 0.8, restitution: 0.05, isSensor: kind === 'plate', filterCategoryBits: kind === 'rail' ? HIT.rail : HIT.prop });
    if (density) setMass(body, density * w * h);
    this.props.push({ kind, body, w, h, home: { x, y, a: 0 } });
    return body;
  }
  private get last() { return this.props[this.props.length - 1]; }
  private rail(x: number, y: number, len: number, rise: number) {
    const a = Math.atan2(rise, len), body = this.add('rail', x + len / 2, y + rise / 2 - 0.03, Math.hypot(len, rise), 0.06, 0); this.last.home.a = a; body.setTransform(this.last.home, a);
  }
  private hinge(a: Body, b: Body, x: number, y: number, limit?: number) {
    this.world.createJoint(new RevoluteJoint({ enableLimit: limit !== undefined, lowerAngle: -(limit ?? 0), upperAngle: limit ?? 0, collideConnected: false }, a, b, { x, y }));
  }
  private seesaw(x: number, y: number, len: number) {
    const h = len * 0.11, pivot = this.add('pivot', x, y + h * 0.45, h * 0.9, h * 0.9, 0), plank = this.add('ramp', x, y + h, len, 0.12, 130);
    this.hinge(pivot, plank, x, y + h);
    const tip = Math.asin(Math.min(1, (h * 2) / len)) * 0.97; // rests with the near end down, ready to climb
    plank.setTransform({ x, y: y + h }, tip); this.props[this.props.length - 1].home = { x, y: y + h, a: tip };
  }
  private bridge(x: number, y: number, len: number, count: number) {
    const w = len / count; let last = this.ground;
    for (let i = 0; i < count; i++) { const plank = this.add('plank', x + (i + 0.5) * w, y - 0.07, w, 0.12, 160); this.hinge(last, plank, x + i * w, y - 0.07); last = plank; }
    this.hinge(last, this.ground, x + len, y - 0.07);
  }
}
