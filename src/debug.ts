import type { Game } from './sim/game';
import type { Controls } from './sim/types';

declare const __BUILD__: string;
/** Seconds of riding kept, between two lines of it, and of lying about after a crash. */
const KEEP = 15, EVERY = 0.2, LYING = 2;
const n = (v: number, d = 2) => String(+v.toFixed(d)), degrees = (a: number) => n((Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI, 0);
const pressed = (c: Controls) => ([['power', c.throttle], ['brake', c.brake], ['lean', c.lean], ['stance', c.stance]] as const).filter(([, v]) => v).map(([k, v]) => `${k} ${n(v, 1)}`).join(', ') || '-';

/** Remembers the last few seconds, so that a problem spot can be reported with how it was reached. */
export class Trail {
  private rows: { at: number; text: string }[] = [];
  private clock = 0;
  private game: Game | null = null;
  private vehicle: Game['vehicle'] | null = null;
  /** When the rider came off, by `clock`. */
  private crashed: number | null = null;

  /** Once a frame. */
  note(g: Game, c: Controls, dt: number) {
    if (g !== this.game) { this.rows = []; this.clock = 0; this.game = g; this.vehicle = g.vehicle; this.crashed = null; }
    if (g.vehicle !== this.vehicle) { this.vehicle = g.vehicle; this.crashed = null; this.rows.push({ at: this.clock, text: `-- back to ${g.checkpoint ? `flag ${g.checkpoint}` : 'the start'}` }); }
    if (this.crashed !== null && this.clock > this.crashed + LYING) return; // keep how it came about, however long they lie there
    this.clock += dt;
    const crash = !g.rider.riding && this.crashed === null, last = this.rows[this.rows.length - 1];
    if (last && !crash && this.clock - last.at < EVERY - 1e-6) return;
    this.rows.push({ at: this.clock, text: this.row(g, c) }); if (crash) { this.crashed = this.clock; this.rows.push({ at: this.clock, text: `-- crashed: ${g.cause}` }); }
    while (this.rows[0].at < this.clock - KEEP) this.rows.shift();
  }
  private row(g: Game, c: Controls) {
    const v = g.vehicle, { chassis } = v, p = g.focus, s = (g.rider.riding ? chassis : g.rider.body.torso).getLinearVelocity();
    return [n(g.time, 1), n(p.x), n(p.y), degrees(chassis.getAngle()), n(s.x, 1), n(s.y, 1), v.wheels.map((w) => (v.onGround(w) ? 'x' : '.')).join(''), pressed(c)].join(' | ');
  }

  report(g: Game, chosen: { level: string; vehicle: string; rider: string }, view: { x: number; y: number; high: number }) {
    const { level } = g, v = g.vehicle, p = v.chassis.getPosition(), s = v.chassis.getLinearVelocity(), flags = level.checkpoints.length - 1, body = g.rider.body.torso.getPosition();
    const to = level.marks[g.checkpoint + 1], next = level.marks.length ? to && `${n(to.x)}, ${n(to.y)}` : `x ${n(level.checkpoints[g.checkpoint + 1] ?? level.finish)}`;
    return ['```', `Over the Bars, build ${__BUILD__}`,
      `course ${chosen.level} (${level.spec.name}), ${chosen.vehicle}, rider ${chosen.rider || 'own'}`,
      `last flag ${g.checkpoint || 'none'} of ${flags}, next at ${next || 'none'}, time ${n(g.time, 1)} s, crashes ${g.crashes}, ${g.finished ? 'finished' : g.rider.riding ? 'riding' : `off: ${g.cause}`}`,
      `vehicle at ${n(p.x)}, ${n(p.y)}, tilt ${degrees(v.chassis.getAngle())} deg, speed ${n(s.x, 1)}, ${n(s.y, 1)}, spin ${n(v.chassis.getAngularVelocity(), 1)} rad/s, facing ${v.way > 0 ? 'right' : 'left'}`,
      ...(g.rider.riding ? [] : [`rider at ${n(body.x)}, ${n(body.y)}`]),
      `view centre ${n(view.x, 1)}, ${n(view.y, 1)}, ${n(view.high, 1)} m high`,
      `last ${KEEP} s: time | x | y | tilt | speed x | speed y | wheels down | controls`, ...this.rows.map((r) => r.text), '```'].join('\n');
  }
}
