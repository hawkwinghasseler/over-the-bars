import { AnimationState, atlasLookup, type Lookup, parseAtlas, Pose, readSkeletonJson, type Skeleton, type Track, WebGLRenderer } from '../../vendor/rigby2d/index.js';
import type { RigData } from '../sim/bodyplan';
import type { Game } from '../sim/game';
import { footTilt, type Rider } from '../sim/rider';
import { ART, clamp, DEG, mix, wrap } from '../sim/units';

const rigs = import.meta.glob<RigData>('../../assets/*.json', { eager: true, import: 'default' });
const atlases = import.meta.glob<string>('../../assets/*.atlas', { eager: true, query: '?raw', import: 'default' });
const pages = import.meta.glob<string>('../../assets/*.png', { eager: true, query: '?url', import: 'default' });
export const rigData = (art: string): RigData => rigs[`../../assets/${art}.json`];

/** A rig that takes its bone positions from the physics each frame. */
class Figure {
  readonly pose: Pose;
  readonly state = new AnimationState();
  private index: Map<string, number>;
  /** Drawn behind everything, in the middle, or in front of the riders. */
  private layer: number[];
  readonly tails: Tail[];
  breath: Track | null = null;
  puff = 0;
  foot: [number, number] = [0, 0];
  constructor(readonly sk: Skeleton, private textures: Lookup) {
    this.pose = new Pose(sk);
    this.index = new Map(sk.bones.map((b, i) => [b.name, i]));
    this.layer = sk.slots.map((s) => (s.name.startsWith('far_') ? 0 : s.name.startsWith('over_') ? 2 : 1));
    this.tails = [0, 1, 2].filter((n) => this.has(`tail${n}_0`)).map((n) => new Tail(this, `tail${n}`));
  }
  has(name: string) { return this.index.has(name); }
  bone(name: string) { return this.pose.local[this.index.get(name)!]; }
  turn(name: string, radians: number) { this.bone(name).rotation = radians / DEG; }
  /** Where a bone starts and which way it points, after the pose is worked out. */
  placed(name: string) { const w = this.pose.world[this.index.get(name)!], o = w.apply([0, 0]), x = w.apply([1, 0]); return { o, angle: Math.atan2(x[1] - o[1], x[0] - o[0]) }; }
  draw(r: WebGLRenderer, layer: number) { r.drawSkeleton(this.sk, this.pose, this.textures, { skip: (i) => this.layer[i] !== layer }); }
}

/** A rounded bar from a to b. */
interface Solid { a: readonly [number, number] | number[]; b: readonly [number, number] | number[]; r: number }
/** Pushes a point of hair out of the body, and lets it drag a little as it slides. */
function keepOut(p: { x: number; y: number; px: number; py: number }, { a, b, r }: Solid, drag: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((p.x - a[0]) * dx + (p.y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1), ox = p.x - a[0] - dx * t, oy = p.y - a[1] - dy * t, d = Math.hypot(ox, oy) || 1;
  if (d >= r) return;
  p.x += (ox / d) * (r - d); p.y += (oy / d) * (r - d); p.px += (p.x - p.px) * drag; p.py += (p.y - p.py) * drag;
}

/** The sharpest bend from one link of a tail to the next, radians: without it a braid can fold up and balance on a shoulder. */
const KINK = 0.9;
/** How far its first link can swing from hanging down: it may stream up and back, but not stand on end. */
const UP = 1.7;
/** Hair or a cape: a chain of points dragged along by its root. For looks only; it never pushes the rider. */
class Tail {
  /** Hangs over the shirt, so it has to lie against the body. Anything drawn behind the body may pass behind it. */
  readonly front: boolean;
  private names: string[] = [];
  private lengths: number[] = [];
  private pts: { x: number; y: number; px: number; py: number }[] = [];
  private rest: number[] = [];
  private way = 1;
  constructor(private f: Figure, name: string) {
    const order = f.sk.slots.map((s) => s.name); this.front = order.indexOf(name) > order.indexOf('torso');
    for (let i = 0; f.has(`${name}_${i}`); i++) { this.names.push(`${name}_${i}`); this.lengths.push(f.sk.bones.find((b) => b.name === `${name}_${i}`)!.length ?? 60); }
  }
  /** `stiff` pulls it back to how it was drawn, against gravity and wind. `solid` is what it lies against, and `chest` the way the chest faces: hair stays behind the neck, or it would hang across the face. */
  swing(dt: number, stiff: number, floor: (x: number) => number, solid: Solid[] = [], chest = 0, way: 1 | -1 = 1) {
    const { f, names, lengths } = this;
    if (!this.rest.length) { f.pose.reset(f.sk); f.pose.updateWorld(f.sk); this.way = 1; this.rest = names.map((n) => f.placed(n).angle); return; }
    if (way !== this.way) { this.way = way; this.rest = this.rest.map((a) => Math.PI - a); this.pts = []; }
    const root = f.placed(names[0]).o, last = this.pts[0];
    if (!last || Math.hypot(root[0] - last.x, root[1] - last.y) > 700) { // first frame, or back at a checkpoint
      let [x, y] = root; this.pts = [{ x, y, px: x, py: y }]; lengths.forEach((l, i) => { x += Math.cos(this.rest[i]) * l; y += Math.sin(this.rest[i]) * l; this.pts.push({ x, y, px: x, py: y }); });
    }
    const ground = this.pts.map((p) => floor(p.x));
    const n = 4, h = Math.max(dt, 1e-4) / n, from = { x: this.pts[0].x, y: this.pts[0].y };
    for (let s = 1; s <= n && dt > 0; s++) {
      const p0 = this.pts[0]; p0.x = mix(from.x, root[0], s / n); p0.y = mix(from.y, root[1], s / n);
      this.pts.forEach((p, i) => {
        if (!i) return;
        const vx = (p.x - p.px) * Math.exp(-3.2 * h), vy = (p.y - p.py) * Math.exp(-3.2 * h), a = this.rest[i - 1], q = this.pts[i - 1], l = lengths[i - 1];
        p.px = p.x; p.py = p.y; p.x += vx + (q.x + Math.cos(a) * l - p.x) * stiff * h * h; p.y += vy - 9.8 * ART * h * h + (q.y + Math.sin(a) * l - p.y) * stiff * h * h;
      });
      for (let k = 0; k < 6; k++) this.pts.forEach((p, i) => { if (!i) return; const q = this.pts[i - 1], dx = p.x - q.x, dy = p.y - q.y, d = Math.hypot(dx, dy) || 1, e = (d - lengths[i - 1]) / d; if (i === 1) { p.x -= dx * e; p.y -= dy * e; } else { p.x -= (dx * e) / 2; p.y -= (dy * e) / 2; q.x += (dx * e) / 2; q.y += (dy * e) / 2; } if (solid.length) { const o = this.pts[0], cx = Math.cos(chest), cy = Math.sin(chest), over = (p.x - o.x) * cx + (p.y - o.y) * cy; if (over > 0) { p.x -= over * cx; p.y -= over * cy; } if (k > 2) for (const c of solid) keepOut(p, c, 0.5); } const r = this.pts[i - 2], along = r ? Math.atan2(q.y - r.y, q.x - r.x) : this.rest[0], bend = wrap(Math.atan2(p.y - q.y, p.x - q.x) - along), most = r ? KINK : UP; if (Math.abs(bend) > most) { const to = along + Math.sign(bend) * most; p.x = q.x + Math.cos(to) * lengths[i - 1]; p.y = q.y + Math.sin(to) * lengths[i - 1]; } if (p.y < ground[i]) { p.y = Math.min(ground[i], this.pts[0].y); p.px += (p.x - p.px) * 0.3; } });
    }
    // The last word: nothing drawn inside the body. The drawing bends between these points, so its middle stays out too.
    this.pts.forEach((p, i) => { if (i) for (const c of solid) keepOut(p, c, 0); p.y = Math.max(p.y, Math.min(ground[i], this.pts[0].y)); });
    let parent = f.placed(names[0]).angle - way * f.bone(names[0]).rotation * DEG;
    names.forEach((bone, i) => { const a = Math.atan2(this.pts[i + 1].y - this.pts[i].y, this.pts[i + 1].x - this.pts[i].x); f.turn(bone, way * (a - parent)); parent = a; });
  }
  settle() { this.pts = []; }
}

/** Draws the rider and vehicle. The physics says where every limb is; Rigby2D bends the shirt and adds the breathing. */
export class Figures {
  private renderer: WebGLRenderer;
  private loaded = new Map<string, Promise<Figure>>();
  private riders: Figure[] = [];
  private vehicle: Figure | null = null;
  private key = '';

  constructor(private gl: WebGL2RenderingContext) { this.renderer = new WebGLRenderer(gl); }

  private load(art: string) {
    let f = this.loaded.get(art);
    if (!f) {
      f = (async () => {
        const image = new Image(); image.src = pages[`../../assets/${art}.png`]; await image.decode();
        const bitmap = await createImageBitmap(image, { premultiplyAlpha: 'none' }), atlas = parseAtlas(atlases[`../../assets/${art}.atlas`]);
        const texture = this.renderer.createTexture(bitmap, { mipmaps: true });
        return new Figure(readSkeletonJson(rigData(art), art).skeleton, atlasLookup(atlas, () => texture));
      })();
      this.loaded.set(art, f);
    }
    return f;
  }

  async use(riderArts: string[], vehicleArt: string) {
    const key = (this.key = `${riderArts}/${vehicleArt}`);
    this.riders = []; this.vehicle = null; // draw nothing until all of it is loaded: the old rig may lack its bones
    const [vehicle, ...riders] = await Promise.all([vehicleArt, ...riderArts].map((art) => this.load(art)));
    if (this.key !== key) return;
    this.riders = riders; this.vehicle = vehicle;
    for (const f of riders) { f.breath = f.state.setAnimation(f.sk, 1, 'breathe', true); for (const t of f.tails) t.settle(); }
  }

  draw(g: Game, width: number, height: number, camera: { x: number; y: number; zoom: number }, dt: number) {
    const { gl, renderer: r, riders, vehicle } = this;
    gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!vehicle || riders.length !== g.riders.length) return;
    this.poseVehicle(vehicle, g); riders.forEach((f, i) => this.poseRider(f, g, g.riders[i], dt));
    r.begin(width, height, { x: camera.x * ART, y: camera.y * ART, zoom: camera.zoom / ART });
    vehicle.draw(r, 0); for (const f of riders) f.draw(r, 0);
    vehicle.draw(r, 1); for (const f of [...riders].reverse()) f.draw(r, 1);
    vehicle.draw(r, 2);
    r.end();
  }

  private poseVehicle(f: Figure, g: Game) {
    const v = g.vehicle, o = v.chassis.getPosition();
    f.pose.reset(f.sk);
    const c = f.bone('chassis'); c.x = o.x * ART; c.y = o.y * ART; f.turn('chassis', v.chassis.getAngle());
    for (const w of v.wheels) {
      const p = v.chassis.getLocalPoint(w.body.getPosition()), b = f.bone(w.spec.bone);
      b.x = p.x * ART; b.y = p.y * ART; f.turn(w.spec.bone, w.body.getAngle() - v.chassis.getAngle());
      if (w.spec.bone === 'wheel_f' && f.has('axle_f')) { const a = f.bone('axle_f'); a.x = b.x; a.y = b.y; }
      if (w.spec.drive && f.has('swing')) { const s = f.bone('swing'); f.turn('swing', Math.atan2(p.y * ART - s.y, p.x * ART - s.x) - Math.atan2(w.spec.at[1] - s.y, w.spec.at[0] - s.x)); }
    }
    if (f.has('blower')) f.turn('blower', v.aim);
    for (const n of ['', '2']) if (f.has('crank' + n)) { f.turn('crank' + n, v.crank); f.turn('pedal_n' + n, -v.crank - 0.2); f.turn('pedal_f' + n, -v.crank - 0.2); }
    f.pose.updateWorld(f.sk);
  }

  private poseRider(f: Figure, g: Game, rider: Rider, dt: number) {
    const b = rider.body, o = b.torso.getPosition(), way = rider.way, a = (n: keyof typeof b) => (way > 0 ? b[n].getAngle() : Math.PI - b[n].getAngle()), torso = a('torso'), riding = rider.riding;
    f.puff += clamp(g.vehicle.effort - f.puff, -dt * 0.08, dt * 0.15);
    if (f.breath) { f.breath.timeScale = 1 + f.puff * 2; f.breath.alpha = 0.5 + f.puff * 0.35; }
    f.state.update(f.sk, dt); f.state.apply(f.sk, f.pose);
    const hip = f.bone('hip'); hip.x = o.x * ART; hip.y = o.y * ART; hip.scale_x = way; // facing left is the same figure in a mirror
    f.turn('torso', torso); f.turn('pelvis', (torso - Math.PI / 2) * 0.5); f.turn('neck', a('neck') - torso); f.turn('head', a('head') - a('neck'));
    const tilt = footTilt(rider.stance);
    (['n', 'f'] as const).forEach((s, i) => {
      f.turn(`thigh_${s}`, a(`thigh_${s}`)); f.turn(`shin_${s}`, a(`shin_${s}`) - a(`thigh_${s}`));
      f.turn(`uarm_${s}`, a(`uarm_${s}`) - torso); f.turn(`farm_${s}`, a(`farm_${s}`) - a(`uarm_${s}`));
      // While riding, the foot follows the pedal or deck; off them it goes back to how it was drawn.
      const rest = rider.plan.footRest;
      f.foot[i] = riding ? wrap(way * g.vehicle.chassis.getAngle() + tilt[i] - a(`shin_${s}`)) : mix(f.foot[i], rest, Math.min(1, dt * 4));
      f.turn(`foot_${s}`, f.foot[i]);
    });
    f.pose.updateWorld(f.sk);
    if (!f.tails.length) return;
    const k = rider.plan.size, at = (n: string) => f.placed(n).o, hips = at('torso'), shoulder = at('uarm_n'), elbow = at('farm_n'), wrist = [elbow[0] + way * Math.cos(a('farm_n')) * rider.plan.farm, elbow[1] + Math.sin(a('farm_n')) * rider.plan.farm];
    const solid: Solid[] = [{ a: elbow, b: wrist, r: 62 * k }, { a: shoulder, b: elbow, r: 78 * k }, { a: hips, b: shoulder, r: 128 * k }];
    for (const t of f.tails) t.swing(Math.min(dt, 0.05), 22, (x) => g.level.under(x / ART, o.y + 0.5) * ART + 20, t.front ? solid : [], way > 0 ? torso - Math.PI / 2 : 1.5 * Math.PI - torso, way);
    f.pose.updateWorld(f.sk);
  }
}
