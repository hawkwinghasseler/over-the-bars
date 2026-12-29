import { AnimationState, atlasLookup, type Lookup, parseAtlas, Pose, readSkeletonJson, type Skeleton, type Track, WebGLRenderer } from '../../vendor/rigby2d/index.js';
import type { RigData } from '../sim/bodyplan';
import type { Game } from '../sim/game';
import { footTilt } from '../sim/rider';
import { ART, clamp, DEG, mix } from '../sim/units';

const rigs = import.meta.glob<RigData>('../../assets/*.json', { eager: true, import: 'default' });
const atlases = import.meta.glob<string>('../../assets/*.atlas', { eager: true, query: '?raw', import: 'default' });
const pages = import.meta.glob<string>('../../assets/*.png', { eager: true, query: '?url', import: 'default' });
export const rigData = (art: string): RigData => rigs[`../../assets/${art}.json`];

/** A rig that takes its bone positions from the physics each frame. */
class Figure {
  readonly pose: Pose;
  readonly state = new AnimationState();
  private index: Map<string, number>;
  private far: boolean[];
  constructor(readonly sk: Skeleton, private textures: Lookup) {
    this.pose = new Pose(sk);
    this.index = new Map(sk.bones.map((b, i) => [b.name, i]));
    this.far = sk.slots.map((s) => s.name.startsWith('far_'));
  }
  has(name: string) { return this.index.has(name); }
  bone(name: string) { return this.pose.local[this.index.get(name)!]; }
  turn(name: string, radians: number) { this.bone(name).rotation = radians / DEG; }
  draw(r: WebGLRenderer, far: boolean) { r.drawSkeleton(this.sk, this.pose, this.textures, { skip: (i) => this.far[i] !== far }); }
}

/** Draws the rider and vehicle. The physics says where every limb is; Rigby2D bends the shirt and adds the breathing. */
export class Figures {
  private renderer: WebGLRenderer;
  private loaded = new Map<string, Promise<Figure>>();
  private rider: Figure | null = null;
  private vehicle: Figure | null = null;
  private breath: Track | null = null;
  private puff = 0;
  private foot: [number, number] = [0, 0];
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

  async use(riderArt: string, vehicleArt: string) {
    const key = (this.key = `${riderArt}/${vehicleArt}`);
    this.rider = this.vehicle = null; // draw nothing until the new pair is loaded: the old rig may lack its bones
    const [rider, vehicle] = await Promise.all([this.load(riderArt), this.load(vehicleArt)]);
    if (this.key !== key) return;
    this.rider = rider; this.vehicle = vehicle;
    this.breath = rider.state.setAnimation(rider.sk, 1, 'breathe', true);
  }

  draw(g: Game, width: number, height: number, camera: { x: number; y: number; zoom: number }, dt: number) {
    const { gl, renderer: r, rider, vehicle } = this;
    gl.viewport(0, 0, width, height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    if (!rider || !vehicle) return;
    this.poseVehicle(vehicle, g); this.poseRider(rider, g, dt);
    r.begin(width, height, { x: camera.x * ART, y: camera.y * ART, zoom: camera.zoom / ART });
    vehicle.draw(r, true); rider.draw(r, true); vehicle.draw(r, false); rider.draw(r, false);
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
    if (f.has('crank')) { f.turn('crank', v.crank); f.turn('pedal_n', -v.crank - 0.2); f.turn('pedal_f', -v.crank - 0.2); }
    f.pose.updateWorld(f.sk);
  }

  private poseRider(f: Figure, g: Game, dt: number) {
    const b = g.rider.body, o = b.torso.getPosition(), a = (n: keyof typeof b) => b[n].getAngle(), torso = a('torso'), riding = g.rider.riding;
    this.puff += clamp(g.vehicle.effort - this.puff, -dt * 0.08, dt * 0.15);
    if (this.breath) { this.breath.timeScale = 1 + this.puff * 2; this.breath.alpha = 0.5 + this.puff * 0.35; }
    f.state.update(f.sk, dt); f.state.apply(f.sk, f.pose);
    const hip = f.bone('hip'); hip.x = o.x * ART; hip.y = o.y * ART;
    f.turn('torso', torso); f.turn('pelvis', (torso - Math.PI / 2) * 0.5); f.turn('head', a('head') - torso);
    const tilt = footTilt(g.vehicle);
    (['n', 'f'] as const).forEach((s, i) => {
      f.turn(`thigh_${s}`, a(`thigh_${s}`)); f.turn(`shin_${s}`, a(`shin_${s}`) - a(`thigh_${s}`));
      f.turn(`uarm_${s}`, a(`uarm_${s}`) - torso); f.turn(`farm_${s}`, a(`farm_${s}`) - a(`uarm_${s}`));
      // While riding, the foot follows the pedal or deck; off them it goes back to how it was drawn.
      const rest = g.rider.plan.footRest;
      this.foot[i] = riding ? g.vehicle.chassis.getAngle() + tilt[i] - a(`shin_${s}`) : mix(this.foot[i], rest, Math.min(1, dt * 4));
      f.turn(`foot_${s}`, this.foot[i]);
    });
    f.pose.updateWorld(f.sk);
  }
}
