import type { P } from './units';

export interface RiderSpec { name: string; art: string; blurb: string; /** Knock (N s) to the head or body that ends the ride. */ headHit: number; bodyHit: number; /** Scales how hard they hold on. */ grip: number }
export interface WheelSpec { bone: string; at: P; radius: number; mass: number; grip: number; spring: number; damping: number; /** Metres before the bump stop. */ travel: number; drive: boolean }
/** Where the rider sits. `hip` is in art units on the chassis; `lean` is degrees forward of upright. */
export interface Posture { hip: P; lean: number }
export interface Postures { neutral: Posture; back: Posture; forward: Posture; crouch?: Posture; tall?: Posture }
/**
 * The legs as a shock absorber, in N/m, N s/m, N and metres. `give` is the damping while the knees fold, capped at `brace` newtons so a
 * hard landing folds them further instead of hitting harder; `rise` is the damping while they straighten; past `travel` they go stiff.
 * `fold` is how many degrees the body tips forward at full travel.
 */
export interface Legs { spring: number; give: number; brace: number; rise: number; travel: number; fold: number }
/** One rider's place on a vehicle. */
export interface Place {
  /** Where the hands hold; null when there is nothing to hold. */
  grip: P | null;
  /** Near foot, then far foot. On a deck the near foot does the kicking. `fixed` pedals always turn with the wheel. */
  feet: { kind: 'pedals'; radius: number; gear: number; at?: P; fixed?: boolean } | { kind: 'pegs'; at: [P, P] } | { kind: 'deck'; at: [P, P] };
  /**
   * Only for things light enough to jump. How far the hips drop and rise (art units) when the rider crouches and springs up.
   * `free`: nothing ties the feet down, so the rider jumps off and the board rolls on underneath. `ollie`: unless leaning back, which brings the board along.
   */
  hop?: { crouch: number; extend: number; free?: boolean; ollie?: boolean };
  /** How the legs soak up landings; seated riders use a stiffer default. */
  legs?: Legs;
  /** Most torque (N m) used to keep the body upright. Lower for a short deck, or it tips. */
  balance?: number;
  /** `crouch` and `tall` are for the stance keys, with no lean. */
  posture: Postures;
  /** Pull (N) at which the hands or the seat let go. */
  hold: { hands: number; seat: number };
}
export interface VehicleSpec extends Place {
  name: string; art: string; blurb: string; mass: number; hull: P[][]; wheels: WheelSpec[];
  /** `all`: the whole body collides with it after a spill, for things to sit inside or stand on. Otherwise only head and torso do, so limbs don't snag. */
  solid?: 'all';
  /** Which way the rider jumps when bailing out, in degrees back from straight up. Negative is forwards, for a seat with a back. */
  bail?: number;
  /** Whose vehicle it is. */
  rider: string;
  /** The course to suggest, for things that cannot go anywhere on their own. */
  course?: string;
  /** What each input does here, for the bottom of the screen. Leave out what it cannot do. */
  does: { power?: string; brake?: string; lean?: string; up?: string; down?: string };
  /** Riders behind the first, each with a place of their own. */
  crew?: (Place & { rider: string })[];
  /** True when only its own riders fit. */
  closed?: boolean;
  /** The only riders who fit, one at a time. */
  only?: string[];
  engine: { torque: number; power: number; topSpeed: number; drag: number; /** Pushed along with a foot, one push for each press: newtons at the hardest, and seconds the longest push takes. */ kick?: { force: number; time: number };
    /** Always pushed by a jet of air from this point: newtons, and how far power and brake swing its push, in degrees. */ thrust?: { force: number; at: P; aim: [number, number] };
    /** One wheel. `assist` is how much of the balancing is done for the player: 1 never falls, 0 falls like a stick. `pedal` is N m. */ unicycle?: { assist: number; pedal: number };
    /** A sprung stick: share of the landing speed it gives back, what a perfectly timed push adds, the slowest and fastest take-off (m/s), and how far it can be aimed (degrees). */ pogo?: { keep: number; push: number; idle: number; most: number; aim: number } }; brake: number; leanTorque: number;
  /** Torque (N m) the rider uses to keep level in the air when not leaning, for things too tippy to land otherwise. */
  steady?: number;
}
/** Rider ids for every place on a vehicle. The first can be swapped; if that rider was already aboard, the vehicle's own takes their place. */
export function crewOf(v: VehicleSpec, first = ''): string[] {
  const front = first || v.rider;
  return [front, ...(v.crew ?? []).map((c) => (c.rider === front ? v.rider : c.rider))];
}
/** Each from 0 or -1 to 1; anything in between comes from a stick or trigger. */
export interface Controls { throttle: number; /** The throttle has a range, so how far it is pressed counts and not how long. */ analog?: boolean; brake: number; /** -1 back, 1 forward. */ lean: number; /** -1 crouched, 1 standing tall. Letting go of a crouch is a spring. */ stance: number; eject: boolean }
export const REST: Controls = { throttle: 0, brake: 0, lean: 0, stance: 0, eject: false };
/** Collision groups. */
export const HIT = { ground: 1, vehicle: 2, rider: 4, prop: 8 } as const;
