import { type Body, type Contact, World } from 'planck';
import { type BodyPlan } from './bodyplan';
import { Level, type LevelSpec, type Prop } from './level';
import { type Limb, LIMBS, Rider } from './rider';
import { type Controls, HIT, REST, type RiderSpec, type VehicleSpec } from './types';
import { ART } from './units';
import { Vehicle } from './vehicle';

export const DT = 1 / 120;
/** Knock (N s) that breaks a crate. */
/** Seconds tipped over with the back or head on the ground before it counts as a fall. */
const DRAGGED = 0.4;
const CRATE = 7;
/** How much of a full turn counts as a flip, and how long it has to be ridden out for. */
const FLIP = 0.8, STUCK = 0.35;
export type CrashCause = 'head' | 'body' | 'grip' | 'jumped' | 'fell' | 'missed' | 'lost' | 'toppled';
export type GameEvent = { type: 'crash'; cause: CrashCause } | { type: 'thud'; x: number; y: number; force: number; rider: boolean } | { type: 'smash'; x: number; y: number } | { type: 'flip'; turns: number; back: boolean } | { type: 'checkpoint' } | { type: 'finish' };

export interface Member { spec: RiderSpec; plan: BodyPlan }

/** One attempt at a level, with no drawing or input in it, so tests can play it too. */
export class Game {
  readonly world = new World({ gravity: { x: 0, y: -9.8 }, allowSleep: true });
  readonly level: Level;
  vehicle!: Vehicle;
  /** Everyone aboard; `rider` is the one in charge. */
  riders: Rider[] = [];
  get rider() { return this.riders[0]; }
  time = 0;
  crashes = 0;
  checkpoint = 0;
  cause: CrashCause | null = null;
  finished = false;
  /** Somersaults landed and ridden away from. */
  flips = 0;
  /** Radians turned since the wheels left the ground, and the flip waiting to be ridden out. */
  private turned = 0;
  private landed: { turns: number; back: boolean; since: number } | null = null;
  events: GameEvent[] = [];
  /** Where the rider came off, to measure the flight. */
  private offAt = 0;
  thrown = 0;
  private lying = 0;
  private dragged = 0;
  private knock: { cause: CrashCause } | null = null;
  private limbOf = new Map<Body, { part: Limb; who: RiderSpec; rider: Rider }>();
  private smashed = new Set<Prop>();

  constructor(level: LevelSpec, readonly crew: Member[], readonly vehicleSpec: VehicleSpec) {
    this.level = new Level(this.world, level);
    /** The rider's part and the vehicle's, if that is what this contact is between. */
    const pair = (c: Contact) => { const a = c.getFixtureA(), b = c.getFixtureB(), la = this.limbOf.get(a.getBody()), lb = this.limbOf.get(b.getBody()); return la && b.getFilterCategoryBits() === HIT.vehicle ? { rider: la.rider, mine: a, theirs: b } : lb && a.getFilterCategoryBits() === HIT.vehicle ? { rider: lb.rider, mine: b, theirs: a } : null; };
    this.world.on('pre-solve', (contact) => { const p = pair(contact); if (p?.rider.passes(p.mine, p.theirs, -Math.min(0, ...(contact.getWorldManifold(null)?.separations ?? [])))) contact.setEnabled(false); });
    this.world.on('end-contact', (contact) => { const p = pair(contact); p?.rider.parted(p.mine, p.theirs); });
    this.world.on('post-solve', (contact, impulse) => {
      const force = impulse.normalImpulses.reduce((a, b) => a + b, 0);
      for (const q of this.level.props) if (q.kind === 'bar' && (q.body === contact.getFixtureA().getBody() || q.body === contact.getFixtureB().getBody())) q.body.setGravityScale(1); // knocked off its posts
      if (force < 6) return;
      const a = contact.getFixtureA().getBody(), b = contact.getFixtureB().getBody(), limb = this.limbOf.get(a) ?? this.limbOf.get(b), who = limb?.who ?? crew[0].spec;
      if (force > CRATE) for (const q of this.level.props) if (q.kind === 'crate' && (q.body === a || q.body === b) && this.moving(q.body === a ? b : a)) this.smashed.add(q);
      const at = contact.getWorldManifold(null)?.points[0];
      if (at && force > 25) this.events.push({ type: 'thud', x: at.x, y: at.y, force, rider: !!limb });
      if (limb?.rider.tossed && [contact.getFixtureA(), contact.getFixtureB()].some((f) => f.getFilterCategoryBits() === HIT.vehicle)) return; // bumping about in the basket is part of the fun
      const edge = this.level.props.some((q) => q.kind === 'sign' && (q.body === a || q.body === b)) ? 0.6 : 1; // a sign's edge hurts more than the ground
      if (limb?.part === 'head' && force > who.headHit * edge) this.knock = { cause: 'head' };
      else if (limb?.part === 'torso' && force > who.bodyHit) this.knock ??= { cause: 'body' };
    });
    this.spawn();
  }

  /** Back to the last checkpoint, on the vehicle, standing still. */
  respawn() {
    for (const b of [...this.riders.flatMap((r) => LIMBS.map((l) => r.body[l])), this.vehicle.chassis, ...this.vehicle.wheels.map((w) => w.body)]) this.world.destroyBody(b);
    this.level.reset(); this.spawn();
  }
  private spawn() {
    const x = this.level.checkpoints[this.checkpoint], w = this.vehicleSpec.wheels;
    const drop = Math.max(...w.map((q) => q.radius - q.at[1])) / ART, ground = Math.max(...w.map((q) => this.level.floor(this.checkpoint, x + q.at[0] / ART)));
    this.vehicle = new Vehicle(this.world, this.vehicleSpec, [x, ground + drop + 0.02]);
    this.board(); this.turned = 0; this.landed = null; this.cause = null; this.knock = null; this.thrown = 0; this.lying = this.dragged = 0;
  }
  /** Puts the crew on the vehicle, facing the way it is set to go. */
  private board() {
    this.riders = this.crew.map((c, i) => new Rider(this.world, c.spec, c.plan, this.vehicle, i ? this.vehicleSpec.crew![i - 1] : this.vehicleSpec));
    this.limbOf = new Map(this.riders.flatMap((r) => LIMBS.map((l) => [r.body[l], { part: l, who: r.spec, rider: r }] as const)));
    const all = [this.vehicle.chassis, ...this.vehicle.wheels.map((q) => q.body), ...this.limbOf.keys()];
    this.vehicle.load = () => { let x = 0, y = 0, vx = 0, vy = 0, mass = 0; for (const b of all) { const k = b.getMass(), p = b.getWorldCenter(), v = b.getLinearVelocity(); mass += k; x += p.x * k; y += p.y * k; vx += v.x * k; vy += v.y * k; } x /= mass; y /= mass; vx /= mass; vy /= mass; let turn = 0, inertia = 0; for (const b of all) { const k = b.getMass(), p = b.getWorldCenter(), v = b.getLinearVelocity(), i = b.getInertia() - k * b.getLocalCenter().lengthSquared(), dx = p.x - x, dy = p.y - y; turn += k * (dx * (v.y - vy) - dy * (v.x - vx)) + i * b.getAngularVelocity(); inertia += k * (dx * dx + dy * dy) + i; } return { x, y, vx, vy, mass, spin: turn / inertia }; };
  }

  /** The rider hops round to face the other way, still moving with the board. */
  private turnRound() {
    const v = this.vehicle, { chassis } = v; v.turning = false;
    if (!this.rider.riding || this.rider.aloft || Math.abs(Math.sin(chassis.getAngle())) > 0.5) return;
    for (const r of this.riders) for (const l of LIMBS) this.world.destroyBody(r.body[l]);
    v.way = v.way > 0 ? -1 : 1; this.board();
    for (const r of this.riders) for (const l of LIMBS) { r.body[l].setLinearVelocity(chassis.getLinearVelocityFromWorldPoint(r.body[l].getWorldCenter())); r.body[l].setAngularVelocity(chassis.getAngularVelocity()); }
  }

  /** The point the camera and the course care about. */
  get focus() { return this.rider.riding ? this.vehicle.chassis.getPosition() : this.rider.body.torso.getPosition(); }

  crash(cause: CrashCause) {
    if (!this.rider.riding || this.finished) return;
    this.vehicle.loose = true; for (const r of this.riders) r.letGo(cause === 'jumped' ? 110 * r.plan.size ** 2.4 : 0);
    this.crashes++; this.cause = cause; this.offAt = this.focus.x;
    this.events.push({ type: 'crash', cause });
  }

  step(input: Controls) {
    const c = this.rider.riding && !this.finished ? this.vehicle.settle(input, DT) : { ...REST, brake: this.finished ? 1 : 0 };
    this.vehicle.aboard = this.riders.filter((r) => !r.tossed || r.clinging).length / this.riders.length; this.vehicle.parked = this.finished; this.vehicle.step(c, DT); if (this.vehicle.turning) this.turnRound(); for (const r of this.riders) r.step(c, DT);
    this.level.step(DT); this.world.step(DT, 20, 14);
    if (!this.finished) this.time += DT;
    if (c.eject) this.crash('jumped');
    if (this.knock) this.crash(this.knock.cause);
    if (this.riders.map((r) => r.overloaded(DT)).includes(true)) this.crash('grip');
    if (this.rider.missed) this.crash('missed');
    if (this.riders.some((r) => r.lost)) this.crash('lost');
    // Lying on its side or back and going nowhere is a fall, even if nothing hit hard.
    // A wheel may still be touching, and a struggling rider keeps it twitching.
    const { chassis, empty } = this.vehicle, l = this.vehicle.load(), over = !empty && Math.cos(chassis.getAngle()) < 0.35, still = over && Math.hypot(l.vx, l.vy) < 0.8;
    this.lying = still ? this.lying + DT : Math.max(0, this.lying - 2 * DT);
    // So is being tipped over with a rider's back or head along the ground, however fast it goes.
    this.dragged = over && this.riders.some((r) => r.down) ? this.dragged + DT : 0;
    if (this.lying > 1 || this.dragged > DRAGGED) this.crash('toppled');
    this.knock = null;
    for (const q of this.smashed) { const p = q.body.getPosition(); this.events.push({ type: 'smash', x: p.x, y: p.y }); this.level.smash(q); }
    this.smashed.clear();
    const { x, y } = this.focus;
    if (y < this.level.bottom - 5) this.crash('fell');
    if (!this.rider.riding) { this.thrown = Math.max(this.thrown, x - this.offAt); return; }
    this.somersault();
    // A place in a built course only counts once you are standing on it, the right way up.
    const got = this.finished || (this.level.marks.length && (Math.cos(chassis.getAngle()) < 0.6 || !this.vehicle.wheels.some((w) => this.vehicle.onGround(w)))) ? null : this.level.reached(this.checkpoint, { x, y });
    if (got === 'checkpoint') this.checkpoint++; if (got === 'finish') this.finished = true; if (got) this.events.push({ type: got });
  }
  /** Counts whole turns made in the air, once the wheels are down again and the rider is still on. */
  private somersault() {
    if (!this.vehicle.wheels.some((w) => this.vehicle.onGround(w))) { this.turned += this.vehicle.chassis.getAngularVelocity() * DT; if (this.landed) this.landed.since = 0; return; }
    const turns = Math.floor(Math.abs(this.turned) / (2 * Math.PI) + 1 - FLIP), back = this.turned * this.vehicle.way > 0; this.turned = 0;
    if (turns) this.landed = { turns: turns + (this.landed?.back === back ? this.landed.turns : 0), back, since: 0 };
    if (this.landed && (this.landed.since += DT) > STUCK) { this.flips += this.landed.turns; this.events.push({ type: 'flip', turns: this.landed.turns, back: this.landed.back }); this.landed = null; }
  }
  /** Crates break against the rider and vehicle, not against each other or the ground. */
  private moving(b: Body) { return this.limbOf.has(b) || b === this.vehicle.chassis || this.vehicle.wheels.some((w) => w.body === b); }
  /** Hands over what happened since the last call. */
  drain() { const e = this.events; this.events = []; return e; }
}
