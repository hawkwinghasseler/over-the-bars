export interface Skeleton { bones: { name: string; length?: number }[]; slots: { name: string }[] }
export interface LocalTransform { x: number; y: number; rotation: number; scale_x: number; scale_y: number }
export interface Track { alpha: number; timeScale: number }
export type Lookup = (name: string) => unknown;
export function parseAtlas(text: string): { pages: { name: string; pma?: boolean }[] };
export function atlasLookup(atlas: ReturnType<typeof parseAtlas>, page: (page: { name: string; pma?: boolean }) => unknown): Lookup;
export function readSkeletonJson(json: unknown, name: string): { skeleton: Skeleton };
export class Pose { constructor(sk: Skeleton); local: LocalTransform[]; world: { apply(p: [number, number]): [number, number] }[]; reset(sk: Skeleton): void; updateWorld(sk: Skeleton): void }
export class AnimationState { setAnimation(sk: Skeleton, track: number, name: string, loop: boolean, mix?: number): Track; update(sk: Skeleton, dt: number): void; apply(sk: Skeleton, pose: Pose): void }
export class WebGLRenderer {
  constructor(gl: WebGLRenderingContext | WebGL2RenderingContext);
  createTexture(image: TexImageSource, options?: { pma?: boolean; linear?: boolean; mipmaps?: boolean }): unknown;
  begin(width: number, height: number, camera: { x: number; y: number; zoom: number }): void;
  drawSkeleton(sk: Skeleton, pose: Pose, textures: Lookup, options?: { skip?: (slot: number) => boolean }): void;
  end(): void;
}
