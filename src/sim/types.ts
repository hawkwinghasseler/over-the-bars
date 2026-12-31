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
  /** Near foot, then far foot. On a deck the near foot does the kicking. `fixed` pedals always turn with the wheel; others freewheel. `cadence` is the fastest the legs can go, in turns a minute: beyond it they add nothing. */
  feet: { kind: 'pedals'; radius: number; gear: number; cadence: number; at?: P; fixed?: boolean; /** Where the feet go when fixed pedals turn faster than the legs can: no power, and a third of the brake, until it slows down. */ off?: P } | { kind: 'pegs'; at: [P, P] } | { kind: 'deck'; at: [P, P] };
  /**
   * Only for things light enough to jump. How far the hips drop and rise (art units) when the rider crouches and springs up.
   * `free`: nothing ties the feet down, so the rider jumps off and the board rolls on underneath. `ollie`: unless leaning back, which brings the board along.
   */
  hop?: { crouch: number; extend: number; free?: boolean; ollie?: boolean; /** Where the hands take hold to pull the vehicle up, when it has no handlebars. */ grab?: P };
  /** A board that can be stood on its tail: the tip of the tail, and how far in front of it the hips go. */
  tail?: [number, number, number];
  /** How the legs soak up landings; seated riders use a stiffer default. */
  legs?: Legs;
  /** Most torque (N m) used to keep the body upright. Lower for a short deck, or it tips. */
  balance?: number;
  /** `crouch` and `tall` are for the stance keys, with no lean. */
  posture: Postures;
  /** Pull (N) at which the hands or the seat let go. */
  hold: { hands: number; seat: number };
  /** In a basket, only holding on a little. Pulled up out of it harder than `lift`, or along it harder than `side` (N), this rider comes loose and tumbles about, and gets back into place after landing in the basket again. `basket` is where the hips count as in it: left, bottom, right, top. */
  loose?: { lift: number; side: number; basket: [number, number, number, number] };
}
export interface VehicleSpec extends Place {
  name: string; art: string; blurb: string; mass: number; hull: P[][]; wheels: WheelSpec[];
  /** `all`: the whole body collides with it after a spill, for things to sit inside or stand on. Otherwise only head and torso do, so limbs don't snag. */
  solid?: 'all';
  /** Which way the rider jumps when bailing out, in degrees back from straight up. Negative is forwards, for a seat with a back. */
  bail?: number;
  /** Whose vehicle it is. */
  rider: string;
  /** The course made for it, picked along with it. */
  course?: string;
  /** The second, harder one made for it. */
  harder?: string;
  /** What each input does here, for the bottom of the screen. Leave out what it cannot do. */
  does: { power?: string; brake?: string; lean?: string; up?: string; down?: string };
  /** Riders behind the first, each with a place of their own. */
  crew?: (Place & { rider: string })[];
  /** True when only its own riders fit. */
  closed?: boolean;
  /** The only riders who fit, one at a time. */
  only?: string[];
  engine: { torque: number; power: number; topSpeed: number; drag: number; /** Fastest backwards, m/s. Hold the brake at a standstill. Left out: no reverse. */ reverse?: number; /** Pushed along with a foot, one push for each press: newtons at the hardest, and seconds the longest push takes. */ kick?: { force: number; time: number };
    /** Always pushed by a jet of air from this point: newtons, how far power and brake can swing its push (degrees), and how fast (degrees a second). It stays where it is left. */ thrust?: { force: number; at: P; aim: [number, number]; turn: number };
    /** One wheel, and nobody helps with the balancing. `pedal` is N m. */ unicycle?: { pedal: number };
    /** A sprung stick: share of the landing speed it gives back, what a perfectly timed push adds, and the slowest and fastest take-off (m/s). */ pogo?: { keep: number; push: number; idle: number; most: number } }; brake: number; leanTorque: number;
  /** How much stronger that twist is with every wheel off the ground. */
  airLean?: number;
  /** Arms held out (N m s): slows every turn, whichever way it goes. It never brings anything back upright. */
  sway?: number;
  /** Leaning against the way it is going, to slow down, works better the faster it goes: this much more for every m/s. */
  rein?: number;
  /** Its wheels go either side of a rail, so it can slide along one on its deck. */
  grinds?: boolean;
  /** A board: with the brake held at a standstill, the rider turns to face the other way and rides off in that direction. */
  turns?: boolean;
  /** W and S move the rider and they stay there, as on things you sit in. Otherwise letting go returns to the middle. */
  holds?: boolean;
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
export const HIT = { ground: 1, vehicle: 2, rider: 4, prop: 8, rail: 16 } as const;
