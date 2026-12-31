import { type Body, CircleShape, type Fixture, PolygonShape, RevoluteJoint, type Shape, WheelJoint, type World } from 'planck';
import { type BodyPlan, reachFor } from './bodyplan';
import { type Controls, HIT, type Legs, type Place, type Posture, type Postures, type RiderSpec } from './types';
import { add, ART, clamp, DEG, mix, type P, rot, wrap } from './units';
import { box, setMass, springJoint, type Vehicle } from './vehicle';

export const LIMBS = ['torso', 'neck', 'head', 'thigh_n', 'shin_n', 'uarm_n', 'farm_n', 'thigh_f', 'shin_f', 'uarm_f', 'farm_f'] as const;
export type Limb = (typeof LIMBS)[number];
const MASS: Record<string, number> = { torso: 38, neck: 1.2, head: 4.3, thigh: 8, shin: 4.5, uarm: 2.2, farm: 1.8 };
/** Shoulder and elbow of each arm in `joints`. */
const ARMS = [[3, 4], [7, 8]] as const;
/** Extra moment of inertia of an adult's neck, kg m2. */
const NECK_TURN = 0.02;
/** The most speed jumping off gives the vehicle in any direction, m/s. */
const RECOIL = 2.5;
/** Seconds it takes to shift onto the tail of a board. */
const SETTLE = 0.7;
/** Up on the tail: the angle the board rests at, metres the weight is kept in front of the tip, and what held-out arms can do about it: N m for each metre it is out and each m/s it drifts, and the most. */
const TAIL = { rest: 0.75, at: 0.1, press: 1400, calm: 450, most: 300 };
/** How far the trigger for lying on the ground reaches beyond the body, in art units: 10 cm. */
const FEEL = 80;
/** Hip and knee of each leg. */
const LEGS = [[1, 2], [5, 6]] as const;
/** Neck and head in `joints`. */
const NECK = [0, 9] as const;
/** How far each joint can turn, in degrees, measured from its parent. */
const RANGE: Record<string, [number, number]> = { neck: [-30, 42], head: [-35, 45], hip: [-215, -35], knee: [-150, 2], shoulder: [-235, 20], elbow: [-2, 150] };
/** Legs of a seated rider, and the weight (N) they carry at rest. */
const SEATED: Legs = { spring: 13000, give: 1500, brace: Infinity, rise: 1500, travel: 0.13, fold: 0 }, WEIGHT = 585;
/** Seconds pushing off, seconds tucked, how fast the legs straighten in art units a second, and their stiffness (N/m) while pushing. */
const HOP = { push: 0.16, tuck: 0.45, speed: 3000, stiff: 39000 };
/** How far above standing the hips rise to meet a landing, in art units. */
const REACH = 40;
/** The most a leg is stretched to meet a landing, as a share of its length. */
const BENT = 0.9;
/** Ankle as seen from the pedal under the ball of the foot, and how the foot is held on it. */
const ANKLE: P = [-78, 105], TOE_DOWN = -12 * DEG;

export const ankleAt = (pedal: P, tilt = TOE_DOWN, size = 1): P => add(pedal, rot([ANKLE[0] * size, ANKLE[1] * size], tilt));
/** What the feet need to know. `size` is the rider's, next to an adult. */
type Stance = { spec: Pick<Place, 'feet' | 'posture'>; size?: number } & Pick<Vehicle, 'crank'> & Partial<Pick<Vehicle, 'lifted' | 'stroke' | 'kicking' | 'groundLine'>>;
/** Tilt of each foot against the vehicle. */
export function footTilt(v: Stance): [number, number] {
  if (v.spec.feet.kind !== 'deck') return [TOE_DOWN, TOE_DOWN];
  const s = v.stroke ?? 0, back = s < 0.5 ? s * 2 : 2 - s * 2;
  return [-(v.kicking ?? 0) * back * 35 * DEG, 0];
}
/** Where the ankles go. */
export function footholds(v: Stance): [P, P] {
  const f = v.spec.feet, k = v.size;
  if (f.kind === 'pegs') return [ankleAt(f.at[0], TOE_DOWN, k), ankleAt(f.at[1], TOE_DOWN, k)];
  if (f.kind === 'deck') {
    const far = ankleAt(f.at[1], 0, k), near = ankleAt(f.at[0], 0, k), out = v.kicking ?? 0;
    if (!out) return [near, far];
    // Push: heel by the front foot, sweeping back along the ground. Return: the same way, lifted.
    const s = v.stroke ?? 0, t = s < 0.5 ? s * 2 : 2 - s * 2, lift = s < 0.5 ? 0 : 130 * Math.sin((s - 0.5) * 2 * Math.PI), hip = v.spec.posture.neutral.hip[0];
    const path = ankleAt([hip + mix(210, -230, t), (v.groundLine ?? 0) + 12 + lift], footTilt(v)[0], k);
    return [[mix(near[0], path[0], out), mix(near[1], path[1], out)], far];
  }
  const c: P = [f.radius * Math.cos(v.crank), f.radius * Math.sin(v.crank)];
  const o = f.at ?? [0, 0], up = f.off ? (v.lifted ?? 0) : 0, foot = (at: P, spread: number) => ankleAt(up ? [mix(at[0], f.off![0] + spread, up), mix(at[1], f.off![1], up)] : at, TOE_DOWN, k);
  return [foot(add(o, c), 40), foot([o[0] - c[0], o[1] - c[1]], -40)];
}
/** The posture for a lean of -1 (back) to 1 (forward) and a stance of -1 (crouched) to 1 (tall). Leaning takes away from the stance, so no limb is overstretched. */
export function postureAt(p: Postures, lean: number, stance = 0): Posture {
  const to = lean < 0 ? p.back : p.forward, up = (stance < 0 ? p.crouch : p.tall) ?? p.neutral, a = Math.abs(lean), b = Math.abs(stance) * (1 - a * 0.6), n = p.neutral;
  const at = (k: (q: Posture) => number) => k(n) + ((k(to) - k(n)) * a + (k(up) - k(n)) * b) / Math.max(1, a + b);
  return { hip: [at((q) => q.hip[0]), at((q) => q.hip[1])], lean: at((q) => q.lean) };
}

/**
 * The rider is a ragdoll from the start. Riding is five extra joints: the seat, two hands and two feet.
 * Coming off is just those joints letting go, so whatever speed and spin the rider had carries on.
 */
export class Rider {
  readonly body = {} as Record<Limb, Body>;
  readonly joints: RevoluteJoint[] = [];
  /** 1 facing right, -1 facing left. Everything here is worked out as if facing right, and mirrored on its way to and from the physics: see `side`, `aim` and `bent`. */
  readonly way: 1 | -1;
  riding = true;
  /** Seconds since coming off. */
  loose = 0;
  /** Slides up and down on a spring: the rider's legs soaking up landings. */
  private seat!: WheelJoint;
  private hands: RevoluteJoint[];
  private feet: RevoluteJoint[] = [];
  private lean = 0;
  private stance01 = 0;
  /** Jumped off the board, and about to land on it again. */
  aloft = false;
  /** Shaken loose in the basket, and tumbling about in or above it. */
  tossed = false;
  /** Seconds lying quietly in the basket, and since getting back into place. */
  private settled = 0;
  private back = 0;
  private flying = 0;
  /** 0..1: up on the tail. */
  private perch = 0;
  private freely = false;
  /** How far hips and feet were from their places when they landed on the board; fades away. */
  private off: { hip: P; feet: [P, P]; hands: [P, P] } = { hip: [0, 0], feet: [[0, 0], [0, 0]], hands: [[0, 0], [0, 0]] };
  /** How fast that fades, a second. */
  private ease = 9;
  /** Hop: how crouched, 0..1, and seconds of push and tuck left. */
  private crouch = 0;
  private hopping = 0;
  private hipShift = 0;
  private legs: Legs;
  /** Metres the knees are folded beyond standing. */
  private folded = 0;
  /** The part of the rider's weight the seat carries at rest, N. */
  private weight: number;
  private pull = { hands: 0, seat: 0 };
  private net: [number, number] = [0, 0];
  private overlaps = new Map<Fixture, Set<Fixture>>();

  constructor(private world: World, readonly spec: RiderSpec, readonly plan: BodyPlan, private vehicle: Vehicle, readonly place: Place = vehicle.spec) {
    this.way = vehicle.way;
    this.legs = place.legs ?? SEATED; this.weight = WEIGHT * plan.size ** 2.4;
    const v = vehicle, w = this.way, pose = postureAt(place.posture, 0), size = plan.size, torso = 90 * DEG - pose.lean * DEG;
    const shoulder = add(pose.hip, rot(plan.shoulder, torso)), neck = add(pose.hip, rot(plan.neck, torso));
    const make = (name: Limb, at: P, angle: number, shapes: Shape[]) => {
      const b = world.createDynamicBody({ position: v.chassis.getWorldPoint({ x: (w * at[0]) / ART, y: at[1] / ART }), angle: v.chassis.getAngle() + (w > 0 ? angle : Math.PI - angle), angularDamping: 0.6 });
      for (const shape of shapes) b.createFixture({ shape, density: 1, friction: 0.55, restitution: 0.08, filterCategoryBits: HIT.rider, filterMaskBits: HIT.ground | HIT.prop | HIT.rail });
      setMass(b, MASS[name.split('_')[0]] * size ** 2.4);
      // A neck is so light that the solver cannot hold a head still on it: the joints turn springy and the head nods. It gets the head's reluctance to turn.
      if (name === 'neck') { const m = { mass: 0, center: { x: 0, y: 0 }, I: 0 }; b.getMassData(m as never); b.setMassData({ ...m, I: m.I + NECK_TURN * size ** 4.4 } as never); }
      return (this.body[name] = b);
    };
    const circle = (x: number, y: number, r: number) => new CircleShape({ x: x / ART, y: (w * y) / ART }, r / ART);
    const pin = (a: Body, b: Body, range: string, torque: number) => {
      const [lo, hi] = RANGE[range], joint = new RevoluteJoint({
        bodyA: a, bodyB: b, localAnchorA: a.getLocalPoint(b.getPosition()), localAnchorB: { x: 0, y: 0 },
        referenceAngle: Math.round((b.getAngle() - a.getAngle() - (w * (lo + hi) * DEG) / 2) / (2 * Math.PI)) * 2 * Math.PI, // a new body's angle is wrapped at half a turn: without this a limit could be a whole turn out
        enableLimit: true, lowerAngle: (w > 0 ? lo : -hi) * DEG, upperAngle: (w > 0 ? hi : -lo) * DEG, enableMotor: true, motorSpeed: 0, maxMotorTorque: torque,
      });
      world.createJoint(joint); this.joints.push(joint);
    };
    const t = make('torso', pose.hip, torso, [box(0, 430 * size, 92 * size), circle(10 * size, 0, 95 * size)]);
    const { skull, headSize: big } = plan;
    pin(t, make('neck', neck, torso, [box(0, skull[0], 34 * size)]), 'neck', 40 * size ** 3);
    const footholdsNow = footholds(this.stance);
    (['n', 'f'] as const).forEach((s, i) => {
      const leg = reachFor(pose.hip, footholdsNow[i], plan.thigh, plan.shin, 1), arm = reachFor(shoulder, place.grip ?? add(shoulder, [i ? -130 : 190, -400]), plan.uarm, plan.farm, -1);
      const foot = ([[-52, 14], [60, 10], [156, -70], [150, -98], [-52, -88]] as P[]).map((p) => { const q = add([plan.shin, 0], rot([p[0] * size, p[1] * size], plan.footRest)); return { x: q[0] / ART, y: (w * q[1]) / ART }; });
      pin(t, make(`thigh_${s}`, pose.hip, leg.upper, [box(0, plan.thigh, 66 * size)]), 'hip', 5);
      pin(this.body[`thigh_${s}`], make(`shin_${s}`, leg.mid, leg.lower, [box(0, plan.shin, 42 * size), new PolygonShape(foot)]), 'knee', 4);
      pin(t, make(`uarm_${s}`, shoulder, arm.upper, [box(0, plan.uarm, 38 * size)]), 'shoulder', 3);
      pin(this.body[`uarm_${s}`], make(`farm_${s}`, arm.mid, arm.lower, [box(0, plan.farm + 20, 32 * size)]), 'elbow', 2);
    });
    pin(this.body.neck, make('head', add(neck, rot(skull, torso)), torso, [circle(72 * big, -36 * big, 112 * big)]), 'head', 26 * size ** 3);
    this.feel();
    const { grip } = place;
    this.hands = grip ? (['farm_n', 'farm_f'] as const).map((n) => this.hold(this.body[n], grip, [plan.farm, 0])) : [];
    this.climbOn(pose.hip, footholdsNow);
  }

  private hold(b: Body, onVehicle: P, onBody: P) {
    const j = new RevoluteJoint({ bodyA: this.vehicle.chassis, bodyB: b, localAnchorA: { x: (this.way * onVehicle[0]) / ART, y: onVehicle[1] / ART }, localAnchorB: { x: onBody[0] / ART, y: onBody[1] / ART }, referenceAngle: 0 });
    this.world.createJoint(j);
    return j;
  }
  /** Seat and feet take hold. */
  private climbOn(hip: P, feet: [P, P]) {
    this.seat = new WheelJoint({ bodyA: this.vehicle.chassis, bodyB: this.body.torso, localAnchorA: { x: (this.way * hip[0]) / ART, y: hip[1] / ART }, localAnchorB: { x: 0, y: 0 }, localAxisA: { x: 0, y: 1 }, enableMotor: true, maxMotorTorque: this.place.balance ?? 450, motorSpeed: 0 });
    this.world.createJoint(this.seat);
    if (this.vehicle.spec.engine.kick || this.vehicle.spec.engine.pogo || this.place.feet.kind !== 'deck') this.scuff(false);
    this.feet = (['shin_n', 'shin_f'] as const).map((n, i) => this.hold(this.body[n], feet[i], [this.plan.shin, 0]));
  }
  /** Straight up off the board: nothing joins the two any more until the feet come down on it. */
  private leap() {
    this.aloft = this.vehicle.empty = true; this.flying = 0; this.hopping = 0; this.hipShift = 0; this.crouch = 0;
    for (const j of [this.seat, ...this.feet]) this.world.destroyJoint(j);
    this.scuff(true);
  }
  /** In the air: knees up on the way up, legs down on the way down, and onto the board if it is there. */
  private fly(c: Controls, dt: number) {
    this.flying += dt; this.balance(c);
    const { torso } = this.body, { chassis } = this.vehicle, falling = torso.getLinearVelocity().y < -0.6, tired = this.plan.size ** 2.4;
    for (const [hip, knee] of LEGS) for (const [index, angle, torque] of [[hip, falling ? -160 : -112, 170], [knee, falling ? -28 : -105, 110]]) {
      this.joints[index].setMaxMotorTorque(torque * tired); this.aim(index, angle * DEG, 14, 14);
    }
    if (c.lean) torso.applyTorque(-c.lean * this.way * 60 * tired, true);
    const local = (b: Body, x: number): P => { const p = chassis.getLocalPoint(b.getWorldPoint({ x: x / ART, y: 0 })); return [this.way * p.x * ART, p.y * ART]; };
    const feet = footholds(this.stance), at = [local(this.body.shin_n, this.plan.shin), local(this.body.shin_f, this.plan.shin)] as [P, P], hip = local(torso, 0), want = postureAt(this.place.posture, 0).hip;
    const low = (at[0][1] + at[1][1] - feet[0][1] - feet[1][1]) / 2;
    if (this.flying > 0.12 && torso.getLinearVelocity().y < chassis.getLinearVelocity().y && low < 30 && low > -260 && Math.abs(hip[0] - want[0]) < 270 && Math.abs(wrap(chassis.getAngle())) < 0.7) {
      this.aloft = this.vehicle.empty = false; this.climbOn(hip, at); this.rest(); this.folded = 0; this.lean = this.stance01 = 0;
      const gap = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]]; this.off = { hip: gap(hip, want), feet: [gap(at[0], feet[0]), gap(at[1], feet[1])], hands: [[0, 0], [0, 0]] };
    }
  }
  /** Shaken out of place: a ragdoll in the basket, that it can bump and carry along, clinging to the rim until the hands are pulled off it too. */
  private toss() {
    for (const j of [this.seat, ...this.feet]) this.world.destroyJoint(j);
    this.feet = []; this.pull.hands = 0; this.tossed = true; this.flying = this.settled = 0; for (const j of this.joints) j.setMotorSpeed(0); this.meetVehicle();
  }
  /** A point of the body as seen from the vehicle, in art units, as if facing right. */
  private onVehicle(b: Body, x = 0): P { const p = this.vehicle.chassis.getLocalPoint(b.getWorldPoint({ x: x / ART, y: 0 })); return [this.way * p.x * ART, p.y * ART]; }
  /** Back in the basket and lying still in it for a moment: up again, and back to where they were. */
  private tumble(dt: number) {
    this.flying += dt;
    const { torso } = this.body, { chassis } = this.vehicle, hip = this.onVehicle(torso), [x0, y0, x1, y1] = this.place.loose!.basket, v = torso.getLinearVelocity(), w = chassis.getLinearVelocityFromWorldPoint(torso.getPosition());
    this.settled = hip[0] > x0 && hip[0] < x1 && hip[1] > y0 && hip[1] < y1 && Math.hypot(v.x - w.x, v.y - w.y) < 1.5 && Math.cos(chassis.getAngle()) > 0.35 && (this.settled > 0 || this.landed) ? this.settled + dt : 0;
    if (this.settled < 0.15 || this.flying < 0.3) return;
    const { grip } = this.place, to = postureAt(this.place.posture, this.lean, this.stance01).hip, feet = footholds(this.stance), at = (['shin_n', 'shin_f'] as const).map((n) => this.onVehicle(this.body[n], this.plan.shin)) as [P, P], hands = (['farm_n', 'farm_f'] as const).map((n) => this.onVehicle(this.body[n], this.plan.farm)) as [P, P];
    const gap = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]], held = this.hands.length > 0;
    this.tossed = false; this.back = this.folded = 0; this.ease = 4; this.overlaps.clear();
    for (const name of LIMBS) for (let f = this.body[name].getFixtureList(); f; f = f.getNext()) if (!f.isSensor()) f.setFilterData({ groupIndex: 0, categoryBits: HIT.rider, maskBits: HIT.ground | HIT.prop | HIT.rail });
    this.climbOn(hip, at); if (grip && !held) this.hands = (['farm_n', 'farm_f'] as const).map((n, i) => this.hold(this.body[n], hands[i], [this.plan.farm, 0]));
    this.off = { hip: gap(hip, to), feet: [gap(at[0], feet[0]), gap(at[1], feet[1])], hands: grip && !held ? [gap(hands[0], grip), gap(hands[1], grip)] : [[0, 0], [0, 0]] };
  }
  /** Some part of the body is on the vehicle. */
  private get landed() {
    for (const n of LIMBS) for (let c = this.body[n].getContactList(); c; c = c.next ?? null) if (c.contact.isTouching() && c.contact.isEnabled() && [c.contact.getFixtureA(), c.contact.getFixtureB()].some((f) => f.getFilterCategoryBits() === HIT.vehicle)) return true;
    return false;
  }
  /** Out of place, but the hands still have the rim. */
  get clinging() { return this.tossed && this.hands.length > 0; }
  /** Out of the basket for good: beside or under it, or left behind. */
  get lost() {
    if (!this.riding || !this.tossed) return false;
    const hip = this.onVehicle(this.body.torso), [x0, y0, x1] = this.place.loose!.basket;
    return Math.hypot(...hip) > 3 * ART || ((hip[0] < x0 - 120 || hip[0] > x1 + 120 || hip[1] < y0 - 60) && this.down);
  }
  /** Legs stop holding a pose of their own, as at the start: on the vehicle, seat and feet place them. */
  private rest() { for (const leg of LEGS) leg.forEach((i, k) => { this.joints[i].setMaxMotorTorque(k ? 4 : 5); this.joints[i].setMotorSpeed(0); }); }
  /** Came down somewhere the board is not. */
  get missed() { return this.riding && this.aloft && (this.flying > 3 || (this.flying > 0.3 && this.vehicle.chassis.getLocalPoint(this.body.torso.getPosition()).y * ART < 250)); }

  /** The back or head is on or just above the ground, or something standing there: see `feel`. */
  get down() {
    for (const n of ['torso', 'head'] as const) for (let c = this.body[n].getContactList(); c; c = c.next ?? null) if (c.contact.isTouching() && (c.contact.getFixtureA().isSensor() || c.contact.getFixtureB().isSensor())) return true;
    return false;
  }
  /** A trigger around the back and head, a little larger than they are. It pushes nothing: a rider dragged along the ground bounces, and would hardly ever quite touch it. */
  private feel() {
    const { size, headSize: big } = this.plan, add = (n: Limb, shape: Shape) => this.body[n].createFixture({ shape, density: 0, isSensor: true, filterCategoryBits: HIT.rider, filterMaskBits: HIT.ground | HIT.prop | HIT.rail });
    add('torso', box(-95 * size - FEEL, 430 * size + FEEL, 92 * size + FEEL)); add('head', new CircleShape({ x: (72 * big) / ART, y: (this.way * -36 * big) / ART }, (112 * big + FEEL) / ART));
  }

  /** What this rider's feet are doing. */
  get stance() { const { crank, lifted, stroke, kicking, groundLine } = this.vehicle; return { spec: this.place, size: this.plan.size, crank, lifted, stroke, kicking, groundLine }; }

  /** Turns a joint towards an angle, as if facing right. */
  private aim(index: number, to: number, gain: number, most: number) { this.joints[index].setMotorSpeed(this.way * clamp((to - this.bent(index)) * gain, -most, most)); }
  private bent(index: number) { return this.way * this.joints[index].getJointAngle(); }
  private limits(index: number): [number, number] { const j = this.joints[index], a = j.getLowerLimit(), b = j.getUpperLimit(); return this.way > 0 ? [a, b] : [-b, -a]; }
  /** A world angle as if facing right, and a body's angle against the vehicle's. */
  private side(b: Body) { return this.way > 0 ? b.getAngle() : Math.PI - b.getAngle(); }

  /** Moves a hold along the vehicle. Planck has no setter for it, but reads the anchor afresh every step. */
  private move(j: RevoluteJoint | WheelJoint, to: P) { const a = j.getLocalAnchorA(); a.x = (this.way * to[0]) / ART; a.y = to[1] / ART; }

  /** Before each physics step: shift weight, pedal, hold the torso up. */
  step(c: Controls, dt: number) {
    if (!this.riding) { this.loose += dt; if (this.loose < 2.5) this.relax(); return; }
    { const v = this.body.torso.getLinearVelocity(), k = -0.22 * (1 + 0.5 * c.stance) * this.plan.size ** 2 * v.length(); const l = this.vehicle.load(); this.body.torso.applyForce({ x: v.x * k, y: v.y * k }, { x: l.x, y: l.y }, true); } // the wind: less of it when tucked down. It pushes on the middle of everything, or it would turn the vehicle upright like a shuttlecock
    this.look(); c = this.way > 0 ? c : { ...c, lean: -c.lean }; if (this.aloft) { this.fly(c, dt); return; } if (this.tossed) { this.tumble(dt); return; } this.back += dt;
    this.lean += clamp(c.lean - this.lean, -5 * dt, 5 * dt); this.stance01 += clamp(c.stance - this.stance01, -6 * dt, 6 * dt);
    const p = this.stall(postureAt(this.place.posture, this.lean, this.stance01), c, dt), fade = Math.exp(-dt * this.ease), { off } = this;
    for (const q of [off.hip, ...off.feet, ...off.hands] as [number, number][]) { q[0] *= fade; q[1] *= fade; }
    if (!this.place.grip) this.balance(c);
    // Folding up is a squat: the hips go back as the chest comes forward, which keeps the weight over the feet.
    const squat = this.hopping > 0 ? 0 : clamp(this.folded / this.legs.travel, 0, 1);
    const height = this.hipHeight(p.hip, c, dt); if (this.aloft) return;
    this.move(this.seat, [p.hip[0] + off.hip[0] - squat * this.legs.fold * 2.3, height + off.hip[1] + (this.weight / (this.hopping > 0 ? SEATED : this.legs).spring) * ART]);
    // Pushing off compresses the same spring as a landing, so the stiffening for landings has to stay out of it.
    const pushing = this.hopping > HOP.tuck, { legs } = this, folded = -this.seat.getJointTranslation() - this.weight / (this.hopping > 0 ? SEATED : legs).spring;
    const closing = (folded - this.folded) / dt, squash = this.hopping > HOP.tuck - 0.1 ? 0 : Math.max(0, folded - legs.travel) / 0.03;
    this.folded = folded;
    if (pushing) springJoint(this.seat, HOP.stiff, SEATED.give);
    else if (this.hopping > 0) springJoint(this.seat, SEATED.spring, SEATED.give); // tucking pulls the vehicle up after the rider
    else springJoint(this.seat, legs.spring * (1 + squash * squash), closing > 0 ? Math.min(legs.give, legs.brace / closing) : legs.rise);
    footholds(this.stance).forEach((f, i) => this.move(this.feet[i], add(f, off.feet[i])));
    if (this.place.loose && this.place.grip) this.hands.forEach((h, i) => this.move(h, add(this.place.grip!, off.hands[i])));
    const { push } = this.vehicle;
    if (push) { const a = this.vehicle.chassis.getAngle() + (this.way > 0 ? 0 : Math.PI); this.body.torso.applyForce({ x: Math.cos(a) * push, y: Math.sin(a) * push }, this.body.torso.getPosition(), true); }
    const want = (90 - p.lean - legs.fold * squat) * DEG, now = this.side(this.body.torso) - this.way * this.vehicle.chassis.getAngle();
    this.seat.setMotorSpeed(this.way * clamp(wrap(want - now) * 18, -9, 9));
  }

  /**
   * Standing on the tail of a board, at the top of a ramp: while the player leans back and the nose is up, the rider stands upright over the tail
   * instead of square to the deck. The weight goes back first and the nose comes up after it, or it would all go over backwards. Letting go, or leaning forward, drops the nose.
   */
  private stall(p: Posture, c: Controls, dt: number): Posture {
    const { tail } = this.place, v = this.vehicle, a = this.way * v.chassis.getAngle(); if (!tail) return p;
    const on = c.lean < -0.5 && c.stance > -0.5 && this.hopping <= 0 && !v.kicking && a < 1.25 && (this.perch ? a > -0.5 && Math.abs(v.speed) < 2.5 : a > -0.2 && Math.abs(v.speed) < 0.45 && v.resting); v.perched = this.perch = clamp(this.perch + (on ? 1 / SETTLE : -5) * dt, 0, 1);
    if (!this.perch) return p;
    const l = v.load(), tip = v.chassis.getWorldPoint({ x: (this.way * tail[0]) / ART, y: tail[1] / ART }), off = this.way * (l.x - tip.x) - TAIL.at;
    this.body.torso.applyTorque(this.way * clamp(off * TAIL.press + this.way * l.vx * TAIL.calm, -TAIL.most, TAIL.most) * this.perch, true);
    const up = add([tail[0], tail[1]], rot([tail[2], p.hip[1]], -TAIL.rest)), k = this.perch * this.perch * (3 - 2 * this.perch);
    return { hip: [mix(p.hip[0], up[0], k), mix(p.hip[1], up[1], k)], lean: mix(p.lean, 8 + TAIL.rest / DEG, k) };
  }

  /** After each physics step: true when the pull on the hands or seat is more than the rider can hold. */
  overloaded(dt: number) {
    if (!this.riding || this.aloft) return false;
    if (this.tossed) {
      this.pull.hands = mix(this.pull.hands, Math.max(0, ...this.hands.map((j) => j.getReactionForce(1 / dt).length())), 0.2);
      if (this.pull.hands > this.place.hold.hands * this.spec.grip) { for (const j of this.hands) this.world.destroyJoint(j); this.hands = []; }
      return false;
    }
    if (this.place.loose) { this.slip(dt); return false; }
    const force = (j: RevoluteJoint | WheelJoint) => { const f = j.getReactionForce(1 / dt); return Math.hypot(f.x, f.y); };
    // Averaged over a few steps: a single-step spike is the solver, not the landing.
    this.pull.hands = mix(this.pull.hands, Math.max(0, ...this.hands.map(force)), 0.2);
    this.pull.seat = mix(this.pull.seat, force(this.seat), 0.2);
    const { hands, seat } = this.place.hold;
    return this.pull.hands > hands * this.spec.grip || this.pull.seat > seat * this.spec.grip;
  }
  /** Comes loose when the vehicle has to hold this rider down, or drag them along, harder than they hold on. */
  private slip(dt: number) {
    let x = 0, y = 0; for (const j of [this.seat, ...this.hands, ...this.feet]) { const f = j.getReactionForce(1 / dt); x += f.x; y += f.y; }
    const { lift, side } = this.place.loose!, f = this.vehicle.chassis.getLocalVector({ x, y }), k = this.spec.grip;
    this.net[0] = mix(this.net[0], f.x, 0.2); this.net[1] = mix(this.net[1], f.y, 0.2);
    if (this.back > 0.6 && (this.net[1] < -lift * k || Math.abs(this.net[0]) > side * k)) this.toss();
  }
  get strain() { return { ...this.pull }; }

  letGo(push = 0) {
    if (!this.riding) return;
    this.riding = false;
    this.scuff(true); for (const j of this.joints) j.setMotorSpeed(0);
    for (const j of this.aloft || this.tossed ? this.hands : [this.seat, ...this.hands, ...this.feet]) this.world.destroyJoint(j);
    this.aloft = this.tossed = false; this.meetVehicle();
    if (push) { // jumping clear: the rider goes up, the vehicle is pushed down
      const a = this.vehicle.chassis.getAngle(), { grip, feet } = this.place, inside = this.vehicle.spec.solid === 'all', up = push * (inside && grip ? 2.3 : grip || feet.kind !== 'deck' ? 1.8 : 1), back = (this.vehicle.spec.bail ?? (grip || feet.kind !== 'deck' ? 23 : 0)) * DEG; // up and back, to clear the saddle or the side
      const tilt = a + this.way * back, j = { x: -Math.sin(tilt) * up, y: Math.cos(tilt) * up };
      const { chassis, spec } = this.vehicle, most = (RECOIL * spec.mass) / (1 + (spec.crew?.length ?? 0)); j.x = clamp(j.x, -most, most); // nobody can push hard sideways off something that light: it would be shot away
      this.body.torso.applyLinearImpulse(j, this.body.torso.getWorldCenter(), true);
      chassis.applyLinearImpulse({ x: -j.x, y: Math.max(-most, -j.y) }, chassis.getWorldCenter(), true); // the ground takes the rest of the push down
    }
  }

  /**
   * Bends the knees while hop is held, straightens them hard on release, then tucks the vehicle up. The ground does the rest.
   * Returns the hip height, which only ever moves as fast as legs can.
   */
  private hipHeight(hip: P, c: Controls, dt: number) {
    const { hop } = this.place;
    let want = 0, rate = 1100;
    if (this.place.legs && this.vehicle.kicking) { // the hips come down only as far as a nearly straight leg needs to push off the ground
      want = Math.min(0, this.above(footholds(this.stance)[0], hip[0], 0.96) - hip[1]) * this.vehicle.kicking;
    }
    if (hop) {
      if (c.stance < -0.5) { want = hop.crouch * c.stance; this.crouch = Math.min(1, this.crouch + dt * 6); this.hopping = 0; }
      else if (this.crouch > 0.2) { this.hopping = HOP.push + HOP.tuck; this.crouch = 0; this.freely = !!hop.free && !(hop.ollie && c.lean < -0.3); }
      if (this.hopping > 0) {
        this.hopping -= dt;
        // Jumping free: part company the moment the push is over, before the feet can drag the board up too.
        if (this.freely && this.hopping < HOP.push + HOP.tuck - 0.04 && (this.hopping <= HOP.tuck || !this.vehicle.wheels.some((w) => this.vehicle.onGround(w)))) { this.freely = false; this.leap(); return hip[1]; }
        if (hop.grab) { if (this.hopping <= 0 || this.hopping > HOP.tuck) this.rest(); else for (const [, knee] of LEGS) { this.joints[knee].setMaxMotorTorque(70); this.joints[knee].setMotorSpeed(-6 * this.way); } } // legs left quite straight would not fold to bring the wheel up
        if (this.hopping > HOP.tuck) { want = hop.extend; rate = HOP.speed; } else { want = -hop.crouch * 0.85; rate = 2000; }
      }
    }
    // Coming down, a standing rider reaches for the ground, to have the whole leg to fold.
    const { chassis, wheels } = this.vehicle;
    if (this.place.legs && c.stance > -0.5 && chassis.getLinearVelocity().y < -1.4 && !wheels.some((w) => this.vehicle.onGround(w))) { want = Math.min(REACH, ...footholds(this.stance).map((f) => this.above(f, hip[0], BENT) - hip[1])); rate = 2000; this.hopping = 0; } // never quite straight: a straight leg is a prop, not a spring
    this.hipShift += clamp(want - this.hipShift, -rate * dt, rate * dt);
    return hip[1] + this.hipShift;
  }

  /** How high the hips can be, at `x`, with a foot at `foot` and that leg stretched to `share` of its length. */
  private above(foot: P, x: number, share: number) { return foot[1] + Math.sqrt(Math.max(0, (share * (this.plan.thigh + this.plan.shin)) ** 2 - (foot[0] - x) ** 2)); }

  /** Neck and head bend back or forward to keep the eyes on the way ahead: level on a slope, along the vehicle once it is far over. */
  private look() {
    const a = this.way * this.vehicle.chassis.getAngle(), [neck, head] = NECK, bend = Math.PI / 2 + a - 0.7 * Math.sin(a) - this.side(this.body.torso);
    const turn = (i: number, to: number) => this.aim(i, clamp(to, ...this.limits(i)), 14, 8);
    turn(neck, bend * 0.45); turn(head, bend - this.bent(neck));
  }

  /** With nothing to hold, the arms are held out for balance: wider in the air. */
  private balance(c: Controls) {
    if (this.place.hop?.grab && (this.crouch > 0 || this.hopping > 0)) return this.grab(this.place.hop.grab);
    const air = this.vehicle.wheels.some((w) => this.vehicle.onGround(w)) ? 0 : 1, wave = this.vehicle.kicking * Math.sin(this.vehicle.stroke * 2 * Math.PI) * 30;
    const want = [-150 + air * 45 + wave + c.lean * 15, -215 - air * 40 + wave + c.lean * 15];
    ARMS.forEach(([shoulder, elbow], i) => {
      for (const [index, angle] of [[shoulder, want[i]], [elbow, 38]] as const) { this.joints[index].setMaxMotorTorque(index === shoulder ? 45 : 20); this.aim(index, angle * DEG, 12, 12); }
    });
  }

  /** Both hands go down to the seat, to pull it up along with the feet. */
  private grab(at: P) {
    const { torso } = this.body, p = this.vehicle.chassis.getWorldPoint({ x: at[0] / ART, y: at[1] / ART }), q = torso.getLocalPoint(p), arm = reachFor(this.plan.shoulder, [q.x * ART, q.y * ART], this.plan.uarm, this.plan.farm, -1);
    for (const [shoulder, elbow] of ARMS) for (const [i, want, torque] of [[shoulder, arm.upper, 45], [elbow, arm.lower - arm.upper, 25]]) {
      const j = this.joints[i], [lo, hi] = [j.getLowerLimit(), j.getUpperLimit()], to = [want, want - 2 * Math.PI, want + 2 * Math.PI].find((a) => a >= lo && a <= hi) ?? clamp(want, lo, hi);
      j.setMaxMotorTorque(torque); j.setMotorSpeed(clamp((to - j.getJointAngle()) * 16, -14, 14));
    }
  }

  /** Legs that are held in place ignore the ground until the rider comes off: a kicking leg by its stroke, others by pedals or pegs. A shin wedged into the end of a ramp would throw the whole bike into the air. */
  private scuff(on: boolean) {
    // Sitting down, the other foot only skims the ground too. On a pogo stick the toes would catch on every hill.
    for (const n of ['shin_n', 'thigh_n', ...(this.place.legs && !this.vehicle.spec.engine.pogo ? [] : ['shin_f', 'thigh_f'] as const)] as const) for (let f = this.body[n].getFixtureList(); f; f = f.getNext()) f.setFilterData({ groupIndex: 0, categoryBits: HIT.rider, maskBits: on ? HIT.ground | HIT.prop | HIT.rail : 0 });
  }

  /** Muscles go slack over the first moments of a fall. */
  private relax() { const k = Math.exp(-this.loose * 1.6), base = [14, 5, 4, 3, 2, 5, 4, 3, 2, 8]; this.joints.forEach((j, i) => j.setMaxMotorTorque(base[i] * this.plan.size ** 3 * (0.25 + 2 * k))); }

  /** Off the vehicle, it is solid: to the whole body when it is something to sit inside or stand on, otherwise to the head and torso only. */
  private meetVehicle() {
    const all = this.vehicle.spec.solid === 'all';
    for (const name of LIMBS) {
      this.body[name].setBullet(all); // the sides are thin
      if (all || name === 'torso' || name === 'head') for (let f = this.body[name].getFixtureList(); f; f = f.getNext()) if (!f.isSensor()) f.setFilterData({ groupIndex: 0, categoryBits: HIT.rider, maskBits: HIT.ground | HIT.prop | HIT.rail | HIT.vehicle });
    }
  }
  /** Parts that already overlapped when the rider came off pass through each other until they have separated, or they would be flung apart. */
  passes(mine: Fixture, theirs: Fixture, depth: number) {
    const through = this.overlaps.get(mine);
    if (through?.has(theirs)) return true;
    if ((this.tossed ? this.flying : this.loose) > 0.03 || depth < 0.03) return false;
    this.overlaps.set(mine, (through ?? new Set()).add(theirs)); return true;
  }
  parted(mine: Fixture, theirs: Fixture) { this.overlaps.get(mine)?.delete(theirs); }
}
