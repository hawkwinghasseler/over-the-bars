import { type Body, BoxShape, CircleShape, PolygonShape, WheelJoint, type World } from 'planck';
import { ART, clamp, DEG, m, type P } from './units';
import { type Controls, HIT, type VehicleSpec, type WheelSpec } from './types';

export interface Wheel { spec: WheelSpec; body: Body; joint: WheelJoint }

/** Sets the total mass of a body whose fixtures were made with density 1. */
export function setMass(body: Body, mass: number) {
  const k = mass / body.getMass();
  for (let f = body.getFixtureList(); f; f = f.getNext()) f.setDensity(f.getDensity() * k);
  body.resetMassData();
}

/** Gives a wheel joint a real stiffness (N/m) and damping (N s/m). Planck asks for a frequency and ratio, which depend on both bodies. */
export function springJoint(j: WheelJoint, stiffness: number, damping: number) {
  const a = j.getBodyA(), c = a.getLocalCenter(), arm = j.getLocalAnchorA().x - c.x, inertia = a.getInertia() - a.getMass() * (c.x * c.x + c.y * c.y);
  const mass = 1 / (1 / a.getMass() + 1 / j.getBodyB().getMass() + (arm * arm) / inertia), omega = Math.sqrt(stiffness / mass);
  j.setSpringFrequencyHz(omega / (2 * Math.PI)); j.setSpringDampingRatio(damping / (2 * mass * omega));
}

export class Vehicle {
  readonly chassis: Body;
  readonly wheels: Wheel[];
  /** Pedal angle in radians; pegs ignore it. */
  crank = 0;
  /** The kicking foot: where it is in its stroke (first half on the ground, second half swinging forward) and how far it has left the deck, 0..1. */
  stroke = 0;
  kicking = 0;
  private wasPressed = false;
  /** Seconds left to act on the last press, and how hard this push is. */
  private asked = 0;
  private pull = 0;
  /** Which way the jet pushes, in radians from straight ahead. */
  aim = 0;
  /** Newtons the ground is giving the kicking foot right now. The rider's body takes it. */
  push = 0;
  /** 0..1, for the engine note and pedalling. */
  effort = 0;

  /** Everything riding along, vehicle included: where its middle is and how it moves. Set by the game. */
  load: () => { x: number; y: number; vx: number; vy: number; mass: number } = () => { const p = this.chassis.getWorldCenter(), v = this.chassis.getLinearVelocity(); return { x: p.x, y: p.y, vx: v.x, vy: v.y, mass: this.spec.mass }; };
  /** Nobody is touching it: the rider has jumped off and means to land on it again. */
  empty = false;
  /** Past the finish: engines off. */
  parked = false;
  /** Someone holds it upright at the start until the player does something. */
  ready = false;
  /** Pogo: seconds since the legs last pushed, how good a push it was, and how fast it came down. */
  private pushed = Infinity;
  private quality = 0;
  private fall = 0;
  private wasDown = false;
  private squeeze = 0;
  private standing = 0;
  private air = 0;
  private rise = 0;
  /** The legs' push, N. */
  private drive = 0;
  /** The extremes the legs last reached, to tell a push from a wobble of the stick. */
  private dip = 0;
  private armed = true;

  constructor(world: World, readonly spec: VehicleSpec, at: P) {
    const filter = { filterCategoryBits: HIT.vehicle, filterMaskBits: HIT.ground | HIT.prop | HIT.rider };
    this.chassis = world.createDynamicBody({ position: { x: at[0], y: at[1] }, angularDamping: 0.3 });
    for (const poly of spec.hull) this.chassis.createFixture({ shape: new PolygonShape(poly.map(m)), density: 1, friction: 0.4, restitution: 0.1, ...filter });
    setMass(this.chassis, spec.mass);
    this.wheels = spec.wheels.map((w) => {
      const c = m(w.at), body = world.createDynamicBody({ position: { x: at[0] + c.x, y: at[1] + c.y }, angularDamping: 0.05, bullet: true });
      body.createFixture({ shape: new CircleShape(w.radius / ART), density: 1, friction: w.grip, restitution: 0.05, ...filter });
      setMass(body, w.mass);
      const joint = new WheelJoint({ enableMotor: true, motorSpeed: 0, maxMotorTorque: 0, frequencyHz: 10, dampingRatio: 0.7 }, this.chassis, body, body.getPosition(), { x: 0, y: 1 });
      world.createJoint(joint);
      return { spec: w, body, joint };
    });
  }

  /** Forward speed along the ground, m/s. */
  get speed() { return this.chassis.getLinearVelocity().x * Math.cos(this.chassis.getAngle()) + this.chassis.getLinearVelocity().y * Math.sin(this.chassis.getAngle()); }

  /** Height of the ground below the deck, in art units, with the wheels at rest. */
  get groundLine() { return Math.max(...this.spec.wheels.map((w) => w.at[1] - w.radius)); }

  /**
   * One press, one push. With a trigger, how far it is pulled sets the force and the foot always finishes its stroke.
   * With a key, the foot pushes for as long as it is held, so a tap is a dab and a long press is a shove.
   */
  private kick(c: Controls, dt: number) {
    const kick = this.spec.engine.kick; this.push = 0; if (!kick) return;
    const pressed = c.throttle > 0.05, grounded = this.wheels.some((w) => this.onGround(w));
    if (pressed && !this.wasPressed) this.asked = 0.3; else this.asked -= dt; // a press just before landing or mid-stroke still counts
    this.wasPressed = pressed;
    if (this.asked > 0 && this.kicking === 0 && grounded && !this.empty && c.stance > -0.5) { this.asked = 0; this.stroke = 0; this.pull = 0; this.kicking = 0.01; }
    if (this.kicking === 0) return;
    if (c.stance < -0.5 || this.empty) { this.kicking = Math.max(0, this.kicking - dt * 14); if (!this.kicking) this.stroke = 0; return; } // crouching brings the foot straight back on
    if (this.stroke < 0.5) {
      this.kicking = Math.min(1, this.kicking + dt * 14); this.pull = Math.max(this.pull, c.throttle);
      this.stroke += (dt / kick.time) * 0.5;
      if ((!c.analog && !pressed && this.kicking === 1) || !grounded) this.stroke = Math.max(this.stroke, 1 - this.stroke); // foot up, and back the way it came
      // A slow kick is a hard one: there is time to lean into it.
      else if (this.stroke < 0.5 && this.speed < this.spec.engine.topSpeed) { this.push = this.pull * kick.force * (1 + 0.6 * clamp(1 - this.speed / 5, 0, 1)) * Math.sin(this.stroke * 2 * Math.PI) * this.kicking; this.effort = this.pull; }
    } else {
      this.stroke += dt / 0.6;
      if (this.stroke > 0.85) this.kicking = Math.max(0, this.kicking - dt * 11);
      this.stroke = this.kicking ? Math.min(1, this.stroke) : 0;
    }
  }

  onGround(wheel: Wheel) {
    for (let c = wheel.body.getContactList(); c; c = c.next ?? null) if (c.contact.isTouching() && ![c.contact.getFixtureA(), c.contact.getFixtureB()].some((f) => f.getFilterCategoryBits() === HIT.rider)) return true;
    return false;
  }

  step(c: Controls, dt: number) {
    const { engine, brake, leanTorque, steady } = this.spec;
    const braking = engine.thrust && !this.parked ? 0 : c.brake, reversing = braking > 0 && c.throttle === 0 && this.speed < 0.6;
    this.effort = 0; this.ready ||= !!(c.throttle || c.brake || c.lean || c.stance);
    for (const w of this.wheels) {
      this.suspend(w);
      const spin = Math.abs(w.joint.getJointSpeed()), r = w.spec.radius / ART;
      let speed = 0, torque = engine.drag;
      if (reversing) { if (w.spec.drive && !(this.spec.feet.kind === 'pedals' && this.spec.feet.fixed)) { speed = 2.5 / r; torque = engine.torque * 0.4; } else torque = brake * braking; }
      else if (braking > 0) torque = brake * braking;
      else if (c.throttle > 0 && w.spec.drive) { const legs = this.spec.feet.kind === 'pedals' ? 1 + 0.35 * Math.max(0, c.stance) : 1; speed = -engine.topSpeed / r; torque = c.throttle * legs * Math.min(engine.torque, engine.power / Math.max(spin, 1)); this.effort = c.throttle; }
      w.joint.setMotorSpeed(speed); w.joint.setMaxMotorTorque(torque);
    }
    this.kick(c, dt);
    if (engine.thrust) { // always running, once someone has touched it
      const { aim, at, force } = engine.thrust, want = (c.throttle * aim[0] + c.brake * aim[1]) * DEG;
      if (!this.parked) this.aim += clamp(want - this.aim, -4 * dt, 4 * dt);
      const a = this.chassis.getAngle() + this.aim, f = this.ready && !this.parked ? force * clamp((engine.topSpeed - this.speed * Math.cos(this.aim)) / 2, 0, 1) : 0;
      this.chassis.applyForce({ x: Math.cos(a) * f, y: Math.sin(a) * f }, this.chassis.getWorldPoint(m(at)), true); this.effort = f ? 1 : 0;
    }
    if (this.empty) return;
    if (steady && !engine.pogo && !c.lean && !this.wheels.some((w) => this.onGround(w))) this.level(0, steady);
    if (engine.unicycle) this.stayUp(c);
    if (engine.pogo) this.bounce(c, dt);
    // The rider's shift of weight is simulated for real; this extra twist is what makes the pitch controllable in the air.
    if (c.lean && !engine.pogo) this.chassis.applyTorque(-c.lean * leanTorque, true);
    const feet = this.spec.feet, drive = this.wheels.find((w) => w.spec.drive);
    if (feet.kind === 'pedals' && drive) { if (feet.fixed) this.crank = drive.body.getAngle() - this.chassis.getAngle(); else if (this.effort > 0) this.crank += clamp(drive.joint.getJointSpeed() / feet.gear, -13, 0) * dt; }
  }

  /** How far the whole load leans forward of the wheel (radians), and how fast that grows. */
  private tip(w: Wheel) {
    const l = this.load(), o = w.body.getPosition(), v = w.body.getLinearVelocity(), h = Math.max(0.3, l.y - o.y);
    return { angle: Math.atan2(l.x - o.x, l.y - o.y), rate: (l.vx - v.x) / h, mass: l.mass, h, speed: l.vx };
  }

  /** A unicycle falls over unless the player keeps the wheel under the rider. A little of that is done for them. */
  private stayUp(c: Controls) {
    const [w] = this.wheels, { engine } = this.spec, t = this.tip(w), { assist, pedal } = engine.unicycle!, weight = t.mass * 9.8 * t.h, push = c.throttle - c.brake;
    if (!this.onGround(w)) { w.joint.setMotorSpeed(0); w.joint.setMaxMotorTorque(4); return; }
    const torque = this.ready ? weight * (assist * t.angle + 0.45 * t.rate) + push * pedal * clamp((engine.topSpeed - t.speed * Math.sign(push)) / 2, 0, 1) : weight * (2.6 * (t.angle + t.speed * 0.1) + 0.75 * t.rate);
    this.effort = Math.abs(push); w.joint.setMotorSpeed(torque > 0 ? -60 : 60); w.joint.setMaxMotorTorque(Math.min(engine.torque, Math.abs(torque)));
  }

  /** Turns the vehicle towards an angle in the air with at most this much torque: the rider throwing their weight about. */
  private level(angle: number, most: number) {
    this.chassis.applyTorque(clamp((angle - this.chassis.getAngle()) * most * 4 - this.chassis.getAngularVelocity() * most * 0.9, -most, most), true);
  }

  /**
   * A pogo stick. In the air the player aims it; on the ground it goes wherever it was pointing. Left alone the bounce dies down to a
   * fidget. Crouching and springing up just as it lands adds height, and staying crouched kills the bounce.
   */
  private bounce(c: Controls, dt: number) {
    const [w] = this.wheels, { engine, steady } = this.spec, { keep, push, idle, most, aim } = engine.pogo!, down = this.onGround(w), squeeze = Math.max(0, w.joint.getJointTranslation()), l = this.load();
    this.pushed += dt; if (this.armed) { this.dip = Math.min(this.dip, c.stance); if (c.stance > this.dip + 0.5) { this.pushed = 0; this.quality = this.dip < -0.5 ? 1 : 0.6; this.armed = false; this.dip = c.stance; } }
    else { this.dip = Math.max(this.dip, c.stance); if (c.stance < this.dip - 0.3) { this.armed = true; this.dip = c.stance; } }
    if (down && !this.wasDown) this.fall = Math.max(0, -l.vy); this.wasDown = down;
    if (squeeze > this.squeeze + 1e-4) this.drive = 0; // going down again
    // Little skips of the tip still count as standing: that is how a dying bounce gets going again.
    this.air = down ? 0 : this.air + dt; this.standing = this.air > 0.2 || this.drive ? 0 : this.standing + dt;
    if (down && !this.drive && ((this.squeeze > 0.03 && squeeze < this.squeeze) || this.standing > 0.6)) { this.rise = clamp(this.fall * (c.stance < -0.5 ? 0.4 : keep), idle, most); this.drive = 1; } // the spring has just begun to push back
    if (down && this.drive && this.pushed < 0.3) { this.rise = Math.min(most, this.rise + push * this.quality * (1 - this.pushed)); this.pushed = Infinity; }
    // Worked out afresh every step from the speed still missing, so a bridge or a seesaw giving way underneath is made up for.
    if (this.drive) { const x = Math.max(0.02, squeeze), v = this.rise; this.drive = clamp((l.mass * ((v * v - l.vy * Math.abs(l.vy)) / 2 + 9.8 * x)) / x - (w.spec.spring * x) / 2, 1, 5000); }
    this.squeeze = squeeze; this.effort = down && this.drive ? 0.7 : 0;
    springJoint(w.joint, w.spec.spring, w.spec.damping);
    if (down && this.drive && squeeze > 0) { // the legs push the stick up and the tip down, equally
      const a = this.chassis.getAngle(), f = { x: -Math.sin(a) * this.drive, y: Math.cos(a) * this.drive };
      this.chassis.applyForce(f, w.body.getPosition(), true); w.body.applyForce({ x: -f.x, y: -f.y }, w.body.getPosition(), true);
    }
    w.joint.setMotorSpeed(0); w.joint.setMaxMotorTorque(400);
    if (!down) this.level(this.ready ? -c.lean * aim * DEG : this.chassis.getAngle() + Math.atan2(l.x - w.body.getPosition().x, l.y - w.body.getPosition().y) + l.vx * 0.2, steady!);
  }

  private suspend(w: Wheel) {
    const over = Math.max(0, Math.abs(w.joint.getJointTranslation()) - w.spec.travel) / 0.02;
    springJoint(w.joint, w.spec.spring * (1 + over * over * 4), w.spec.damping);
  }
}

export const box = (x0: number, x1: number, half: number) => new BoxShape((x1 - x0) / 2 / ART, half / ART, { x: (x0 + x1) / 2 / ART, y: 0 }, 0);
