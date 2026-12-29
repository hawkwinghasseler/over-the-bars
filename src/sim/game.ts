import { type Body, World } from 'planck';
import { type BodyPlan } from './bodyplan';
import { Level, type LevelSpec, type Prop } from './level';
import { LIMBS, Rider } from './rider';
import { type Controls, REST, type RiderSpec, type VehicleSpec } from './types';
import { ART } from './units';
import { Vehicle } from './vehicle';

export const DT = 1 / 120;
/** Knock (N s) that breaks a crate. */
const CRATE = 18;
export type CrashCause = 'head' | 'body' | 'grip' | 'jumped' | 'fell';
export type GameEvent = { type: 'crash'; cause: CrashCause } | { type: 'thud'; x: number; y: number; force: number; rider: boolean } | { type: 'smash'; x: number; y: number } | { type: 'checkpoint' } | { type: 'finish' };

/** One attempt at a level, with no drawing or input in it, so tests can play it too. */
export class Game {
  readonly world = new World({ gravity: { x: 0, y: -9.8 }, allowSleep: true });
  readonly level: Level;
  vehicle!: Vehicle;
  rider!: Rider;
  time = 0;
  crashes = 0;
  checkpoint = 0;
  cause: CrashCause | null = null;
  finished = false;
  events: GameEvent[] = [];
  /** Where the rider came off, to measure the flight. */
  private offAt = 0;
  thrown = 0;
  private knock: { cause: CrashCause } | null = null;
  private limbOf = new Map<Body, string>();
  private smashed = new Set<Prop>();

  constructor(level: LevelSpec, readonly riderSpec: RiderSpec, readonly vehicleSpec: VehicleSpec, readonly plan: BodyPlan) {
    this.level = new Level(this.world, level);
    this.world.on('post-solve', (contact, impulse) => {
      const force = impulse.normalImpulses.reduce((a, b) => a + b, 0);
      if (force < 6) return;
      const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody(), limb = this.limbOf.get(a) ?? this.limbOf.get(b);
      if (force > CRATE) for (const q of this.level.props) if (q.kind === 'crate' && (q.body === a || q.body === b) && this.moving(q.body === a ? b : a)) this.smashed.add(q);
      const at = contact.getWorldManifold(null)?.points[0];
      if (at && force > 25) this.events.push({ type: 'thud', x: at.x, y: at.y, force, rider: !!limb });
      if (limb === 'head' && force > this.riderSpec.headHit) this.knock = { cause: 'head' };
      else if (limb === 'torso' && force > this.riderSpec.bodyHit) this.knock ??= { cause: 'body' };
    });
    this.spawn();
  }

  /** Back to the last checkpoint, on the vehicle, standing still. */
  respawn() {
    for (const b of [...LIMBS.map((l) => this.rider.body[l]), this.vehicle.chassis, ...this.vehicle.wheels.map((w) => w.body)]) this.world.destroyBody(b);
    this.level.reset(); this.spawn();
  }
  private spawn() {
    const x = this.level.checkpoints[this.checkpoint], w = this.vehicleSpec.wheels;
    const drop = Math.max(...w.map((q) => q.radius - q.at[1])) / ART, ground = Math.max(...w.map((q) => this.level.heightAt(x + q.at[0] / ART)));
    this.vehicle = new Vehicle(this.world, this.vehicleSpec, [x, ground + drop + 0.02]);
    this.rider = new Rider(this.world, this.riderSpec, this.plan, this.vehicle);
    this.limbOf = new Map(LIMBS.map((l) => [this.rider.body[l], l]));
    this.cause = null; this.knock = null; this.thrown = 0;
  }

  /** The point the camera and the course care about. */
  get focus() { return this.rider.riding ? this.vehicle.chassis.getPosition() : this.rider.body.torso.getPosition(); }

  crash(cause: CrashCause) {
    if (!this.rider.riding || this.finished) return;
    this.rider.letGo(cause === 'jumped' ? 110 : 0);
    this.crashes++; this.cause = cause; this.offAt = this.focus.x;
    this.events.push({ type: 'crash', cause });
  }

  step(input: Controls) {
    const c = this.rider.riding && !this.finished ? input : { ...REST, brake: this.finished ? 1 : 0 };
    this.vehicle.step(c, DT); this.rider.step(c, DT);
    this.world.step(DT, 20, 14);
    if (!this.finished) this.time += DT;
    if (c.eject) this.crash('jumped');
    if (this.knock) this.crash(this.knock.cause);
    if (this.rider.overloaded(DT)) this.crash('grip');
    this.knock = null;
    for (const q of this.smashed) { const p = q.body.getPosition(); this.events.push({ type: 'smash', x: p.x, y: p.y }); this.level.smash(q); }
    this.smashed.clear();
    const { x, y } = this.focus;
    if (y < this.level.bottom - 5) this.crash('fell');
    if (!this.rider.riding) { this.thrown = Math.max(this.thrown, x - this.offAt); return; }
    const next = this.level.checkpoints[this.checkpoint + 1];
    if (next !== undefined && x > next) { this.checkpoint++; this.events.push({ type: 'checkpoint' }); }
    if (!this.finished && x > this.level.finish) { this.finished = true; this.events.push({ type: 'finish' }); }
  }
  /** Crates break against the rider and vehicle, not against each other or the ground. */
  private moving(b: Body) { return this.limbOf.has(b) || b === this.vehicle.chassis || this.vehicle.wheels.some((w) => w.body === b); }
  /** Hands over what happened since the last call. */
  drain() { const e = this.events; this.events = []; return e; }
}
