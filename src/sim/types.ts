import type { P } from './units';

export interface RiderSpec { name: string; art: string; blurb: string; /** Knock (N s) to the head or body that ends the ride. */ headHit: number; bodyHit: number; /** Scales how hard they hold on. */ grip: number }
export interface WheelSpec { bone: string; at: P; radius: number; mass: number; grip: number; spring: number; damping: number; /** Metres before the bump stop. */ travel: number; drive: boolean }
/** Where the rider sits. `hip` is in art units on the chassis; `lean` is degrees forward of upright. */
export interface Posture { hip: P; lean: number }
/**
 * The legs as a shock absorber, in N/m, N s/m, N and metres. `give` is the damping while the knees fold, capped at `brace` newtons so a
 * hard landing folds them further instead of hitting harder; `rise` is the damping while they straighten; past `travel` they go stiff.
 * `fold` is how many degrees the body tips forward at full travel.
 */
export interface Legs { spring: number; give: number; brace: number; rise: number; travel: number; fold: number }
export interface VehicleSpec {
  name: string; art: string; blurb: string; mass: number; hull: P[][]; wheels: WheelSpec[];
  engine: { torque: number; power: number; topSpeed: number; drag: number; /** Pushed along with a foot: newtons during the push, pushes a second. */ kick?: { force: number; rate: number } }; brake: number; leanTorque: number;
  /** Where the hands hold; null when there is nothing to hold. */
  grip: P | null;
  /** Near foot, then far foot. On a deck the near foot does the kicking. */
  feet: { kind: 'pedals'; radius: number; gear: number } | { kind: 'pegs'; at: [P, P] } | { kind: 'deck'; at: [P, P] };
  /** How far the hips drop and rise (art units) to spring off the ground. */
  hop?: { crouch: number; extend: number };
  /** How the legs soak up landings; seated riders use a stiffer default. */
  legs?: Legs;
  /** Most torque (N m) used to keep the body upright. Lower for a short deck, or it tips. */
  balance?: number;
  posture: { neutral: Posture; back: Posture; forward: Posture };
  /** Pull (N) at which the hands or the seat let go. */
  hold: { hands: number; seat: number };
}
export interface Controls { throttle: number; brake: number; /** -1 back, 1 forward. */ lean: number; /** Hold to crouch, let go to spring. */ hop: boolean; eject: boolean }
export const REST: Controls = { throttle: 0, brake: 0, lean: 0, hop: false, eject: false };
/** Collision groups. */
export const HIT = { ground: 1, vehicle: 2, rider: 4, prop: 8 } as const;
