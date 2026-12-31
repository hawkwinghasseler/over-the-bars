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

/** How much faster than the vehicle a powered wheel can spin in the air, m/s. */
const SPIN = 4;
/** Grip of the tail of a board, which stops it when it is stood on. */
const TAIL_DRAG = 1.2;
/** How fast a rider can shuffle along on the tail, m/s. */
const SHUFFLE = 0.35;
/** Seconds at a standstill before the brake becomes reverse, so that stopping on a slope does not send you backwards. */
const PAUSE = 0.25;

export class Vehicle {
  readonly chassis: Body;
  readonly wheels: Wheel[];
  /** Pedal angle in radians; pegs ignore it. */
  crank = 0;
  /** 0..1: how far the feet have left fixed pedals that turn too fast to follow. */
  lifted = 0;
  private lost = false;
  /** How fast the legs turn the pedals, radians a second. */
  private legs = 0;
  /** The kicking foot: where it is in its stroke (first half on the ground, second half swinging forward) and how far it has left the deck, 0..1. */
  stroke = 0;
  kicking = 0;
  private wasPressed = false;
  /** Seconds left to act on the last press, and how hard this push is. */
  private asked = 0;
  private pull = 0;
  /** Which way the jet pushes, in radians from straight ahead. */
  aim = 0;
  /** The posture being held. */
  private stance = 0;
  /** Newtons the ground is giving the kicking foot right now. The rider's body takes it. */
  push = 0;
  /** 0..1, for the engine note and pedalling. */
  effort = 0;

  /** Everything riding along, vehicle included: where its middle is and how it moves. Set by the game. */
  load: () => { x: number; y: number; vx: number; vy: number; mass: number; /** How fast the whole of it turns, radians a second. */ spin: number } = () => { const p = this.chassis.getWorldCenter(), v = this.chassis.getLinearVelocity(); return { x: p.x, y: p.y, vx: v.x, vy: v.y, mass: this.spec.mass, spin: this.chassis.getAngularVelocity() }; };
  /** Nobody is touching it: the rider has jumped off and means to land on it again. */
  empty = false;
  /** The rider has come off for good: it only rolls and falls from here. */
  loose = false;
  /** Seconds the brake has been held at a standstill. After a moment that means backwards. */
  private halted = 0;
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
    const filter = { filterCategoryBits: HIT.vehicle, filterMaskBits: HIT.ground | HIT.prop | HIT.rider | HIT.rail };
    this.chassis = world.createDynamicBody({ position: { x: at[0], y: at[1] }, angularDamping: 0.3 });
    for (const poly of spec.hull) this.chassis.createFixture({ shape: new PolygonShape(poly.map(m)), density: 1, friction: spec.tail && poly.some((q) => Math.abs(q[0]) >= Math.abs(spec.tail![0])) ? TAIL_DRAG : 0.4, restitution: 0.1, ...filter });
    setMass(this.chassis, spec.mass);
    this.wheels = spec.wheels.map((w) => {
      const c = m(w.at), body = world.createDynamicBody({ position: { x: at[0] + c.x, y: at[1] + c.y }, angularDamping: 0.05, bullet: true });
      body.createFixture({ shape: new CircleShape(w.radius / ART), density: 1, friction: w.grip, restitution: 0.05, ...filter, filterMaskBits: filter.filterMaskBits & (spec.grinds ? ~HIT.rail : ~0) });
      setMass(body, w.mass);
      const joint = new WheelJoint({ enableMotor: true, motorSpeed: 0, maxMotorTorque: 0, frequencyHz: 10, dampingRatio: 0.7 }, this.chassis, body, body.getPosition(), { x: 0, y: 1 });
      world.createJoint(joint);
      return { spec: w, body, joint };
    });
  }

  /** 1 when the rider faces right, -1 left. Only boards can be turned round on. */
  way: 1 | -1 = 1;
  /** 0..1: the rider is standing on the tail, and has stopped pressing it down. */
  perched = 0;
  /** The rider wants to face the other way: the game sees to it. */
  turning = false;

  /** Speed the way the rider faces, m/s. */
  get going() { return this.way * this.speed; }
  /** Speed along the ground to the right, m/s. */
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
    if (this.asked > 0 && this.kicking === 0 && grounded && !this.empty && !this.perched && c.stance > -0.5) { this.asked = 0; this.stroke = 0; this.pull = 0; this.kicking = 0.01; }
    if (this.kicking === 0) return;
    if (c.stance < -0.5 || this.empty) { this.kicking = Math.max(0, this.kicking - dt * 14); if (!this.kicking) this.stroke = 0; return; } // crouching brings the foot straight back on
    if (this.stroke < 0.5) {
      this.kicking = Math.min(1, this.kicking + dt * 14); this.pull = Math.max(this.pull, c.throttle);
      this.stroke += (dt / kick.time) * 0.5;
      if ((!c.analog && !pressed && this.kicking === 1) || !grounded) this.stroke = Math.max(this.stroke, 1 - this.stroke); // foot up, and back the way it came
      // A slow kick is a hard one: there is time to lean into it.
      else if (this.stroke < 0.5 && this.going < this.spec.engine.topSpeed) { this.push = this.pull * kick.force * (1 + 0.6 * clamp(1 - this.going / 5, 0, 1)) * Math.sin(this.stroke * 2 * Math.PI) * this.kicking; this.effort = this.pull; }
    } else {
      this.stroke += dt / 0.6;
      if (this.stroke > 0.85) this.kicking = Math.max(0, this.kicking - dt * 11);
      this.stroke = this.kicking ? Math.min(1, this.stroke) : 0;
    }
  }

  /** Turns what the player presses into where the rider is, for vehicles on which a posture stays until it is changed. */
  settle(c: Controls, dt: number): Controls {
    if (!this.spec.holds) return c;
    this.stance = clamp(this.stance + c.stance * 2.5 * dt, -1, 1);
    return { ...c, stance: this.stance };
  }

  onGround(wheel: Wheel) { return this.touching(wheel.body); }
  /** Whether any of it rests on something, the tail or the frame included. */
  get resting() { return this.wheels.some((w) => this.onGround(w)) || this.touching(this.chassis); }
  /** The frame itself is on the ground, not just the wheels. */
  get grounded() { return this.touching(this.chassis); }
  private touching(body: Body) {
    for (let c = body.getContactList(); c; c = c.next ?? null) if (c.contact.isTouching() && ![c.contact.getFixtureA(), c.contact.getFixtureB()].some((f) => f.getFilterCategoryBits() === HIT.rider)) return true;
    return false;
  }

  step(c: Controls, dt: number) {
    const { engine, brake, leanTorque } = this.spec;
    const { feet } = this.spec, pedals = feet.kind === 'pedals' ? feet : null, fastest = pedals ? (pedals.cadence * 2 * Math.PI) / 60 : 0;
    if (pedals?.off) {
      const turning = Math.abs(this.wheels.find((w) => w.spec.drive)!.joint.getJointSpeed()) / pedals.gear;
      this.lost = turning > fastest * (this.lost ? 0.8 : 1); this.lifted = clamp(this.lifted + (this.lost ? 6 : -4) * dt, 0, 1);
      if (this.lifted) c = { ...c, throttle: 0, brake: c.brake * 0.33 };
    }
    this.effort = 0; this.ready ||= !!(c.throttle || c.brake || c.lean || c.stance);
    const braking = engine.thrust && !this.parked ? 0 : c.brake, back = (engine.reverse || this.spec.turns) && braking > 0.5 && c.throttle === 0 && !this.parked && !this.loose ? (engine.reverse ?? 1) : 0;
    this.halted = back && (this.halted > PAUSE || this.speed < 0.3) ? this.halted + dt : 0; if (back && !this.spec.turns && this.speed < -0.8) this.halted = Infinity; // already rolling backwards: straight into reverse
    const reversing = this.halted > PAUSE && !this.spec.turns; if (this.spec.turns && this.halted > PAUSE) { this.turning = true; this.halted = -Infinity; } // once for each press
    for (const w of this.wheels) {
      this.suspend(w);
      const spin = Math.abs(w.joint.getJointSpeed()), r = w.spec.radius / ART;
      let speed = 0, torque = engine.drag;
      if (reversing) { if (w.spec.drive) { speed = back / r; torque = Math.min(engine.torque, engine.power / Math.max(spin, 1)) * braking; } }
      else if (braking > 0) torque = brake * braking;
      else if (pedals && w.spec.drive) {
        // The clutch: the legs have to catch up with the wheel before they push it, and past their own top speed they only spin.
        const wheel = Math.max(0, -w.joint.getJointSpeed()) / pedals.gear, caught = pedals.fixed || this.legs >= Math.min(wheel, fastest) - 0.3, room = clamp((fastest - wheel) / 3, 0, 1);
        this.legs = c.throttle > 0 ? Math.min(this.legs + (12 + 38 * c.throttle) * dt, fastest * (0.5 + c.throttle / 2), Math.max(wheel, wheel < fastest ? wheel + 0.2 : fastest)) : Math.max(0, this.legs - 30 * dt);
        if (c.throttle > 0) { this.effort = c.throttle * 0.6; if (caught && room) { speed = -fastest * pedals.gear; torque = c.throttle * room * (1 + 0.35 * Math.max(0, c.stance)) * Math.min(engine.torque, engine.power / Math.max(spin, 1)); this.effort = c.throttle; } }
      } else if (c.throttle > 0 && (this.way > 0 ? w.spec.drive : engine.torque && !w.spec.drive)) { // facing left, the other wheel is the back one
        speed = (-this.way * (this.onGround(w) ? engine.topSpeed : Math.min(engine.topSpeed, Math.max(0, this.going) + SPIN))) / r; torque = c.throttle * Math.min(engine.torque, engine.power / Math.max(spin, 1)); this.effort = c.throttle; }
      // Nobody at the controls: the motor dies and takes the extra spin out of the wheel, or it would shoot off on landing.
      if (this.loose && !this.onGround(w) && spin * r > Math.abs(this.speed) + 0.5) { speed = -this.speed / r; torque = Math.max(brake, engine.torque) * 0.5; }
      w.joint.setMotorSpeed(speed); w.joint.setMaxMotorTorque(torque);
    }
    this.kick(c, dt);
    if (engine.thrust) { // always running, once someone has touched it, and it stays where it was pointed
      const { aim, at, force, turn } = engine.thrust;
      if (!this.parked) this.aim = clamp(this.aim + (c.throttle - c.brake) * turn * DEG * dt, aim[1] * DEG, aim[0] * DEG);
      const a = this.chassis.getAngle() + this.aim, f = this.ready && !this.parked ? force * clamp((engine.topSpeed - this.speed * Math.cos(this.aim)) / 2, 0, 1) : 0;
      this.chassis.applyForce({ x: Math.cos(a) * f, y: Math.sin(a) * f }, this.chassis.getWorldPoint(m(at)), true); this.effort = f ? 1 : 0;
    }
    if (this.empty || this.loose) return; // no legs to balance it
    if (engine.unicycle) this.stayUp(c);
    if (engine.pogo) this.bounce(c, dt);
    // Up on the tail, power shuffles the board along, to get it right to the edge of a ramp.
    if (this.perched > 0.9 && c.throttle && this.touching(this.chassis)) this.chassis.applyForceToCenter({ x: this.way * clamp((SHUFFLE - this.going) * 4000, 0, 700) * c.throttle, y: 0 }, true);
    // The rider's shift of weight is simulated for real; this extra twist is what makes the pitch controllable in the air. Nothing else ever turns a vehicle.
    if (c.lean) this.chassis.applyTorque(-c.lean * leanTorque * (c.lean * this.way < 0 && this.perched ? 0 : 1) * (this.resting ? 1 : (this.spec.airLean ?? 1)) * (1 + (this.spec.rein ?? 0) * Math.max(0, -Math.sign(c.lean) * this.load().vx)), true);
    if (this.spec.sway && this.ready) this.chassis.applyTorque(-this.load().spin * this.spec.sway * (engine.pogo || this.wheels.some((w) => this.onGround(w)) ? 1 : 0.3), true); // arms out: tips slower, but never back up. A pogo stick is mostly steered in the air, the rest should still turn there
    const drive = this.wheels.find((w) => w.spec.drive); if (braking > 0) this.legs = 0;
    if (pedals && drive) { if (pedals.fixed) this.crank = drive.body.getAngle() - this.chassis.getAngle(); else this.crank -= this.legs * dt; }
  }

  /** How far the whole load leans forward of the wheel (radians), and how fast that grows. */
  private tip(w: Wheel) {
    const l = this.load(), o = w.body.getPosition(), v = w.body.getLinearVelocity(), h = Math.max(0.3, l.y - o.y);
    return { angle: Math.atan2(l.x - o.x, l.y - o.y), rate: (l.vx - v.x) / h, mass: l.mass, h, speed: l.vx };
  }

  /** A unicycle falls over unless the player keeps the wheel under the rider: the pedals do what the player says and nothing more. */
  private stayUp(c: Controls) {
    const [w] = this.wheels, { engine } = this.spec, t = this.tip(w), { pedal } = engine.unicycle!, weight = t.mass * 9.8 * t.h, push = c.throttle - c.brake;
    if (!this.onGround(w)) { w.joint.setMotorSpeed(0); w.joint.setMaxMotorTorque(4); return; }
    const torque = this.ready ? push * pedal * clamp((engine.topSpeed - t.speed * Math.sign(push)) / 2, 0, 1) : weight * (2.6 * (t.angle + t.speed * 0.1) + 0.75 * t.rate);
    this.effort = Math.abs(push); w.joint.setMotorSpeed(torque > 0 ? -60 : 60); w.joint.setMaxMotorTorque(Math.min(engine.torque, Math.abs(torque)));
  }

  /** Holds the vehicle at an angle. Only for the wait before the player's first move. */
  private level(angle: number, most = 1700) {
    this.chassis.applyTorque(clamp((angle - this.chassis.getAngle()) * most * 4 - this.chassis.getAngularVelocity() * most * 0.9, -most, most), true);
  }

  /**
   * A pogo stick. In the air the player turns it, and has to stop it turning; on the ground it goes wherever it was pointing. Left alone the bounce dies down to a
   * fidget. Crouching and springing up just as it lands adds height, and staying crouched kills the bounce.
   */
  private bounce(c: Controls, dt: number) {
    const [w] = this.wheels, { engine } = this.spec, { keep, push, idle, most } = engine.pogo!, down = this.onGround(w), squeeze = Math.max(0, w.joint.getJointTranslation()), l = this.load();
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
    if (!down && !this.ready) this.level(this.chassis.getAngle() + Math.atan2(l.x - w.body.getPosition().x, l.y - w.body.getPosition().y) + l.vx * 0.2);
  }

  private suspend(w: Wheel) {
    const over = Math.max(0, Math.abs(w.joint.getJointTranslation()) - w.spec.travel) / 0.02;
    springJoint(w.joint, w.spec.spring * (1 + over * over * 4), w.spec.damping);
  }
}

export const box = (x0: number, x1: number, half: number) => new BoxShape((x1 - x0) / 2 / ART, half / ART, { x: (x0 + x1) / 2 / ART, y: 0 }, 0);
