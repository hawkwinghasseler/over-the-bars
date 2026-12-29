import { type Body, CircleShape, type Fixture, PolygonShape, RevoluteJoint, type Shape, WheelJoint, type World } from 'planck';
import { type BodyPlan, reachFor } from './bodyplan';
import { type Controls, HIT, type Posture, type RiderSpec } from './types';
import { add, ART, clamp, DEG, mix, type P, rot, wrap } from './units';
import { box, setMass, springJoint, type Vehicle } from './vehicle';

export const LIMBS = ['torso', 'head', 'thigh_n', 'shin_n', 'uarm_n', 'farm_n', 'thigh_f', 'shin_f', 'uarm_f', 'farm_f'] as const;
export type Limb = (typeof LIMBS)[number];
const MASS: Record<string, number> = { torso: 38, head: 5.5, thigh: 8, shin: 4.5, uarm: 2.2, farm: 1.8 };
/** How far each joint can turn, in degrees, measured from its parent. */
const RANGE: Record<string, [number, number]> = { neck: [-40, 45], hip: [-215, -35], knee: [-150, 2], shoulder: [-235, 20], elbow: [-2, 150] };
/** The legs as a spring (N/m, N s/m). `sag` is how far the rider's weight settles it, `travel` how far it folds before going stiff. */
const LEGS = { spring: 13000, damping: 1500, sag: 0.045, travel: 0.13 };
/** Ankle as seen from the pedal under the ball of the foot, and how the foot is held on it. */
const ANKLE: P = [-78, 105], TOE_DOWN = -12 * DEG;

export const ankleAt = (pedal: P): P => add(pedal, rot(ANKLE, TOE_DOWN));
export function footholds(v: Pick<Vehicle, 'spec' | 'crank'>): [P, P] {
  const f = v.spec.feet;
  if (f.kind === 'pegs') return [ankleAt(f.at[0]), ankleAt(f.at[1])];
  const c: P = [f.radius * Math.cos(v.crank), f.radius * Math.sin(v.crank)];
  return [ankleAt(c), ankleAt([-c[0], -c[1]])];
}
/** The posture for a lean of -1 (back) to 1 (forward). */
export function postureAt(p: { neutral: Posture; back: Posture; forward: Posture }, lean: number): Posture {
  const to = lean < 0 ? p.back : p.forward, t = Math.abs(lean);
  return { hip: [mix(p.neutral.hip[0], to.hip[0], t), mix(p.neutral.hip[1], to.hip[1], t)], lean: mix(p.neutral.lean, to.lean, t) };
}

/**
 * The rider is a ragdoll from the start. Riding is five extra joints: the seat, two hands and two feet.
 * Coming off is just those joints letting go, so whatever speed and spin the rider had carries on.
 */
export class Rider {
  readonly body = {} as Record<Limb, Body>;
  readonly joints: RevoluteJoint[] = [];
  riding = true;
  /** Seconds since coming off. */
  loose = 0;
  /** Slides up and down on a spring: the rider's legs soaking up landings. */
  private seat: WheelJoint;
  private hands: RevoluteJoint[];
  private feet: RevoluteJoint[];
  private lean = 0;
  private pull = { hands: 0, seat: 0 };
  private clear = new Set<Fixture>();

  constructor(private world: World, readonly spec: RiderSpec, readonly plan: BodyPlan, private vehicle: Vehicle) {
    const v = vehicle, o = v.chassis.getPosition(), pose = postureAt(v.spec.posture, 0), torso = 90 * DEG - pose.lean * DEG;
    const shoulder = add(pose.hip, rot(plan.shoulder, torso)), neck = add(pose.hip, rot(plan.neck, torso));
    const make = (name: Limb, at: P, angle: number, shapes: Shape[]) => {
      const b = world.createDynamicBody({ position: { x: o.x + at[0] / ART, y: o.y + at[1] / ART }, angle, angularDamping: 0.6 });
      for (const shape of shapes) b.createFixture({ shape, density: 1, friction: 0.55, restitution: 0.08, filterCategoryBits: HIT.rider, filterMaskBits: HIT.ground | HIT.prop });
      setMass(b, MASS[name.split('_')[0]]);
      return (this.body[name] = b);
    };
    const circle = (x: number, y: number, r: number) => new CircleShape({ x: x / ART, y: y / ART }, r / ART);
    const pin = (a: Body, b: Body, range: string, torque: number) => {
      const [lo, hi] = RANGE[range], joint = new RevoluteJoint({
        bodyA: a, bodyB: b, localAnchorA: a.getLocalPoint(b.getPosition()), localAnchorB: { x: 0, y: 0 }, referenceAngle: 0,
        enableLimit: true, lowerAngle: lo * DEG, upperAngle: hi * DEG, enableMotor: true, motorSpeed: 0, maxMotorTorque: torque,
      });
      world.createJoint(joint); this.joints.push(joint);
    };
    const t = make('torso', pose.hip, torso, [box(0, 430, 92), circle(10, 0, 95)]);
    make('head', neck, torso + 12 * DEG, [circle(120, -42, 112)]);
    pin(t, this.body.head, 'neck', 14);
    const footholdsNow = footholds(v);
    (['n', 'f'] as const).forEach((s, i) => {
      const leg = reachFor(pose.hip, footholdsNow[i], plan.thigh, plan.shin, 1), arm = reachFor(shoulder, v.spec.grip, plan.uarm, plan.farm, -1);
      const foot = ([[-52, 14], [60, 10], [156, -70], [150, -98], [-52, -88]] as P[]).map((p) => { const q = add([plan.shin, 0], rot(p, plan.footRest)); return { x: q[0] / ART, y: q[1] / ART }; });
      pin(t, make(`thigh_${s}`, pose.hip, leg.upper, [box(0, plan.thigh, 66)]), 'hip', 5);
      pin(this.body[`thigh_${s}`], make(`shin_${s}`, leg.mid, leg.lower, [box(0, plan.shin, 42), new PolygonShape(foot)]), 'knee', 4);
      pin(t, make(`uarm_${s}`, shoulder, arm.upper, [box(0, plan.uarm, 38)]), 'shoulder', 3);
      pin(this.body[`uarm_${s}`], make(`farm_${s}`, arm.mid, arm.lower, [box(0, plan.farm + 20, 32)]), 'elbow', 2);
    });
    const hold = (b: Body, onVehicle: P, onBody: P) => {
      const j = new RevoluteJoint({ bodyA: v.chassis, bodyB: b, localAnchorA: { x: onVehicle[0] / ART, y: onVehicle[1] / ART }, localAnchorB: { x: onBody[0] / ART, y: onBody[1] / ART }, referenceAngle: 0 });
      world.createJoint(j);
      return j;
    };
    this.seat = new WheelJoint({ bodyA: v.chassis, bodyB: t, localAnchorA: { x: pose.hip[0] / ART, y: pose.hip[1] / ART }, localAnchorB: { x: 0, y: 0 }, localAxisA: { x: 0, y: 1 }, enableMotor: true, maxMotorTorque: 450, motorSpeed: 0 });
    world.createJoint(this.seat);
    this.hands = (['farm_n', 'farm_f'] as const).map((n) => hold(this.body[n], v.spec.grip, [plan.farm, 0]));
    this.feet = (['shin_n', 'shin_f'] as const).map((n, i) => hold(this.body[n], footholdsNow[i], [plan.shin, 0]));
  }

  /** Moves a hold along the vehicle. Planck has no setter for it, but reads the anchor afresh every step. */
  private static move(j: RevoluteJoint | WheelJoint, to: P) { const a = j.getLocalAnchorA(); a.x = to[0] / ART; a.y = to[1] / ART; }

  /** Before each physics step: shift weight, pedal, hold the torso up. */
  step(c: Controls, dt: number) {
    if (!this.riding) { this.loose += dt; this.meetVehicle(); if (this.loose < 2.5) this.relax(); return; }
    this.lean += clamp(c.lean - this.lean, -5 * dt, 5 * dt);
    const p = postureAt(this.vehicle.spec.posture, this.lean);
    Rider.move(this.seat, [p.hip[0], p.hip[1] + LEGS.sag * ART]);
    const squash = Math.max(0, -this.seat.getJointTranslation() - LEGS.sag - LEGS.travel) / 0.03;
    springJoint(this.seat, LEGS.spring * (1 + squash * squash), LEGS.damping);
    footholds(this.vehicle).forEach((f, i) => Rider.move(this.feet[i], f));
    const want = 90 * DEG - p.lean * DEG, now = this.body.torso.getAngle() - this.vehicle.chassis.getAngle();
    this.seat.setMotorSpeed(clamp(wrap(want - now) * 18, -9, 9));
  }

  /** After each physics step: true when the pull on the hands or seat is more than the rider can hold. */
  overloaded(dt: number) {
    if (!this.riding) return false;
    const force = (j: RevoluteJoint | WheelJoint) => { const f = j.getReactionForce(1 / dt); return Math.hypot(f.x, f.y); };
    // Averaged over a few steps: a single-step spike is the solver, not the landing.
    this.pull.hands = mix(this.pull.hands, Math.max(...this.hands.map(force)), 0.2);
    this.pull.seat = mix(this.pull.seat, force(this.seat), 0.2);
    const { hands, seat } = this.vehicle.spec.hold;
    return this.pull.hands > hands * this.spec.grip || this.pull.seat > seat * this.spec.grip;
  }
  get strain() { return { ...this.pull }; }

  letGo(push = 0) {
    if (!this.riding) return;
    this.riding = false;
    for (const j of [this.seat, ...this.hands, ...this.feet]) this.world.destroyJoint(j);
    if (push) { // jumping clear: the rider goes up, the vehicle is pushed down just as hard
      const a = this.vehicle.chassis.getAngle(), j = { x: -Math.sin(a) * push, y: Math.cos(a) * push };
      this.body.torso.applyLinearImpulse(j, this.body.torso.getWorldCenter(), true);
      this.vehicle.chassis.applyLinearImpulse({ x: -j.x, y: -j.y }, this.vehicle.chassis.getWorldCenter(), true);
    }
  }

  /** Muscles go slack over the first moments of a fall. */
  private relax() { const k = Math.exp(-this.loose * 1.6), base = [14, 5, 4, 3, 2, 5, 4, 3, 2]; this.joints.forEach((j, i) => j.setMaxMotorTorque(base[i] * (0.25 + 2 * k))); }

  /** Once a limb is clear of the vehicle the two can collide; doing it while they overlap would fling them apart. */
  private meetVehicle() {
    const parts = [this.vehicle.chassis, ...this.vehicle.wheels.map((w) => w.body)];
    for (const name of LIMBS) for (let f = this.body[name].getFixtureList(); f; f = f.getNext()) {
      if (this.clear.has(f)) continue;
      const a = f.getAABB(0);
      const touching = parts.some((b) => { for (let g = b.getFixtureList(); g; g = g.getNext()) { const q = g.getAABB(0); if (a.lowerBound.x < q.upperBound.x && q.lowerBound.x < a.upperBound.x && a.lowerBound.y < q.upperBound.y && q.lowerBound.y < a.upperBound.y) return true; } return false; });
      if (touching) continue;
      f.setFilterData({ groupIndex: 0, categoryBits: HIT.rider, maskBits: HIT.ground | HIT.prop | HIT.vehicle });
      this.clear.add(f);
    }
  }
}
