import { type Body, BoxShape, CircleShape, PolygonShape, WheelJoint, type World } from 'planck';
import { ART, clamp, m, type P } from './units';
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
  /** Newtons the ground is giving the kicking foot right now. The rider's body takes it. */
  push = 0;
  /** 0..1, for the engine note and pedalling. */
  effort = 0;

  constructor(world: World, readonly spec: VehicleSpec, at: P) {
    const filter = { filterCategoryBits: HIT.vehicle, filterMaskBits: HIT.ground | HIT.prop };
    this.chassis = world.createDynamicBody({ position: { x: at[0], y: at[1] }, angularDamping: 0.3 });
    for (const poly of spec.hull) this.chassis.createFixture({ shape: new PolygonShape(poly.map(m)), density: 1, friction: 0.4, restitution: 0.1, ...filter });
    setMass(this.chassis, spec.mass);
    this.wheels = spec.wheels.map((w) => {
      const c = m(w.at), body = world.createDynamicBody({ position: { x: at[0] + c.x, y: at[1] + c.y }, angularDamping: 0.05 });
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

  private kick(c: Controls, dt: number) {
    const kick = this.spec.engine.kick; this.push = 0; if (!kick) return;
    const grounded = this.wheels.some((w) => this.onGround(w)), going = c.throttle > 0 && !c.hop && grounded && this.speed < this.spec.engine.topSpeed;
    this.kicking = clamp(this.kicking + (going || (this.kicking > 0 && this.stroke < 0.5 && grounded) ? 7 : -5) * dt, 0, 1);
    if (this.kicking === 0) { this.stroke = 0; return; }
    this.stroke = (this.stroke + kick.rate * dt) % 1; this.effort = going ? 1 : 0;
    // A slow kick is a hard one: there is time to lean into it.
    if (going && this.stroke < 0.5) this.push = kick.force * (1 + 1.4 * clamp(1 - this.speed / 5, 0, 1)) * Math.sin(this.stroke * 2 * Math.PI) * this.kicking;
  }

  onGround(wheel: Wheel) {
    for (let c = wheel.body.getContactList(); c; c = c.next ?? null) if (c.contact.isTouching()) return true;
    return false;
  }

  step(c: Controls, dt: number) {
    const { engine, brake, leanTorque } = this.spec;
    const reversing = c.brake > 0 && c.throttle === 0 && this.speed < 0.6;
    this.effort = 0;
    for (const w of this.wheels) {
      this.suspend(w);
      const spin = Math.abs(w.joint.getJointSpeed()), r = w.spec.radius / ART;
      let speed = 0, torque = engine.drag;
      if (reversing) { if (w.spec.drive) { speed = 2.5 / r; torque = engine.torque * 0.4; } }
      else if (c.brake > 0) torque = brake * c.brake;
      else if (c.throttle > 0 && w.spec.drive) { speed = -engine.topSpeed / r; torque = c.throttle * Math.min(engine.torque, engine.power / Math.max(spin, 1)); this.effort = c.throttle; }
      w.joint.setMotorSpeed(speed); w.joint.setMaxMotorTorque(torque);
    }
    this.kick(c, dt);
    // The rider's shift of weight is simulated for real; this extra twist is what makes the pitch controllable in the air.
    if (c.lean) this.chassis.applyTorque(-c.lean * leanTorque, true);
    const feet = this.spec.feet, drive = this.wheels.find((w) => w.spec.drive);
    if (feet.kind === 'pedals' && drive && this.effort > 0) this.crank += clamp(drive.joint.getJointSpeed() / feet.gear, -13, 0) * dt;
  }

  private suspend(w: Wheel) {
    const over = Math.max(0, Math.abs(w.joint.getJointTranslation()) - w.spec.travel) / 0.02;
    springJoint(w.joint, w.spec.spring * (1 + over * over * 4), w.spec.damping);
  }
}

export const box = (x0: number, x1: number, half: number) => new BoxShape((x1 - x0) / 2 / ART, half / ART, { x: (x0 + x1) / 2 / ART, y: 0 }, 0);
