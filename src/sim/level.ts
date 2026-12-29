import { type Body, BoxShape, ChainShape, CircleShape, PolygonShape, RevoluteJoint, type World } from 'planck';
import { HIT } from './types';
import { setMass } from './vehicle';

/**
 * A level is a list of pieces laid end to end from left to right, in metres.
 * Ground: flat, slope, hill, kicker (a ramp that ends in a drop), pit, steps, bumps.
 * On the ground at the current spot: crates, seesaw, bridge (spans a pit of its own), log, hurdle (a loose bar at this height: jump it or knock it off), checkpoint, finish.
 */
export type Piece =
  | ['flat', number] | ['slope', number, number] | ['grade', number, number] | ['hill', number, number] | ['kicker', number, number]
  | ['pit', number, number] | ['steps', number, number, number] | ['bumps', number, number, number]
  | ['crates', number, number, number] | ['seesaw', number] | ['bridge', number, number] | ['log', number] | ['hurdle', number]
  | ['checkpoint'] | ['finish'];
export interface LevelSpec { name: string; blurb: string; sky: [string, string]; hills: [string, string]; ground: [string, string]; pieces: Piece[] }

export interface Prop { kind: 'bar' | 'crate' | 'plank' | 'ramp' | 'log' | 'pivot'; body: Body; w: number; h: number; home: { x: number; y: number; a: number } }
export const START = 6;
/** A seesaw's plank: thin at the ends, so small wheels can roll on. */
export const rampOutline = (w: number, h: number) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, -h / 2 + 0.015], [w / 2 - 0.7, h / 2], [-w / 2 + 0.7, h / 2], [-w / 2, -h / 2 + 0.015]].map(([x, y]) => ({ x, y }));

export class Level {
  readonly points: { x: number; y: number }[] = [{ x: -8, y: 5 }, { x: -8, y: 0 }];
  readonly checkpoints: number[] = [START];
  readonly props: Prop[] = [];
  finish = Infinity;
  readonly bottom: number;
  readonly ground: Body;

  constructor(private world: World, readonly spec: LevelSpec) {
    let x = 0, y = 0;
    const later: (() => void)[] = [], to = (nx: number, ny: number) => { this.points.push({ x: (x = nx), y: (y = ny) }); };
    const curve = (len: number, f: (t: number) => number) => { const x0 = x, y0 = y, n = Math.max(6, Math.ceil(len / 0.4)); for (let i = 1; i <= n; i++) to(x0 + (len * i) / n, y0 + f(i / n)); };
    this.points.push({ x, y });
    for (const p of spec.pieces) {
      const at = { x, y };
      switch (p[0]) {
        case 'flat': to(x + p[1], y); break;
        case 'grade': to(x + p[1], y + p[2]); break;
        case 'slope': curve(p[1], (t) => p[2] * t * t * (3 - 2 * t)); break;
        case 'hill': curve(p[1], (t) => p[2] * Math.sin(Math.PI * t) ** 2); break;
        case 'kicker': curve(p[1], (t) => p[2] * t * t); to(x + 0.05, y - p[2]); break;
        case 'pit': to(x + 0.1, y - p[2]); to(x + p[1] - 0.2, y); to(x + 0.1, y + p[2]); break;
        case 'steps': for (let i = 0; i < p[1]; i++) { to(x + 0.02, y + p[3]); to(x + p[2], y); } break;
        case 'bumps': for (let i = 0; i < p[1]; i++) curve(p[2], (t) => p[3] * Math.sin(Math.PI * t) ** 2); break;
        case 'crates': later.push(() => { for (let c = 0; c < p[1]; c++) for (let r = 0; r < p[2]; r++) this.add('crate', at.x + (c + 0.5) * p[3] * 1.02, at.y + (r + 0.5) * p[3], p[3], p[3], 14); }); break;
        case 'log': later.push(() => this.add('log', at.x, at.y + p[1] * 0.4, p[1] * 2, p[1] * 2, 0)); break;
        case 'hurdle': later.push(() => { const b = this.add('bar', at.x, at.y + p[1], 0.07, 0.07, 300); b.setGravityScale(0); b.setAwake(false); }); break;
        case 'seesaw': later.push(() => this.seesaw(at.x + p[1] / 2, at.y, p[1])); to(x + p[1], y); break;
        case 'bridge': later.push(() => this.bridge(at.x, at.y, p[1], p[2])); to(x + 0.1, y - 6); to(x + p[1] - 0.2, y); to(x + 0.1, y + 6); break;
        case 'checkpoint': this.checkpoints.push(x); break;
        case 'finish': this.finish = x; break;
      }
    }
    to(x + 25, y); this.points.push({ x, y: y + 12 });
    this.bottom = Math.min(...this.points.map((q) => q.y));
    this.ground = world.createBody();
    this.ground.createFixture({ shape: new ChainShape(this.points, false), friction: 0.95, filterCategoryBits: HIT.ground });
    for (const f of later) f();
  }

  /** Highest ground at x. */
  heightAt(x: number) {
    let best = -Infinity;
    for (let i = 1; i < this.points.length; i++) {
      const a = this.points[i - 1], b = this.points[i];
      if (a.x <= x && x <= b.x && b.x > a.x) best = Math.max(best, a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
    }
    return best;
  }

  /** Takes a smashed crate out of play until the next attempt. */
  smash(crate: Prop) { crate.body.setActive(false); }

  /** Puts crates, planks and logs back where they started. */
  reset() {
    for (const { kind, body, home } of this.props) { body.setActive(true); body.setTransform(home, home.a); body.setLinearVelocity({ x: 0, y: 0 }); body.setAngularVelocity(0); body.setAwake(kind !== 'bar'); if (kind === 'bar') body.setGravityScale(0); }
  }

  private add(kind: Prop['kind'], x: number, y: number, w: number, h: number, density: number) {
    const body = density ? this.world.createDynamicBody({ position: { x, y } }) : this.world.createBody({ position: { x, y } });
    body.createFixture({ shape: kind === 'log' || kind === 'pivot' ? new CircleShape(w / 2) : kind === 'ramp' ? new PolygonShape(rampOutline(w, h)) : new BoxShape(w / 2, h / 2), density: 1, friction: 0.8, restitution: 0.05, filterCategoryBits: HIT.prop });
    if (density) setMass(body, density * w * h);
    this.props.push({ kind, body, w, h, home: { x, y, a: 0 } });
    return body;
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
