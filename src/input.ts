import type { Controls, VehicleSpec } from './sim/types';
import { clamp } from './sim/units';

/** Weight is WASD, or the arrows for the other hand. Power has more keys because tapping Shift five times opens a Windows prompt, and a Steam Deck in desktop mode sends Ctrl and Alt for its shoulder buttons. */
const KEYS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], back: ['KeyA', 'ArrowLeft'], forward: ['KeyD', 'ArrowRight'], power: ['ShiftLeft', 'ShiftRight', 'Space', 'AltLeft', 'AltRight'], brake: ['ControlLeft', 'ControlRight'] };
const OURS = new Set([...Object.values(KEYS).flat(), 'KeyE', 'KeyR', 'KeyC', 'Tab', 'Enter', 'Escape']);
/** Buttons of a standard gamepad. */
const PAD = { a: 0, b: 1, y: 3, brake: 6, power: 7, view: 8, menu: 9, up: 12, down: 13, left: 14, right: 15 } as const;
type Reading = { axes: readonly number[]; buttons: readonly { pressed: boolean; value: number }[]; timestamp?: number };
/** A pad as the standard layout. Browsers on Linux may pass on an Xbox-style one (which is what Steam pretends to be) just as the system numbers it: triggers and arrows are axes there. */
export function standard(p: Reading & { mapping: string }): Reading | null {
  if (p.mapping === 'standard') return p;
  if (p.axes.length < 8 || p.buttons.length < 10) return null;
  const [lx, ly, lt, rx, ry, rt, dx, dy] = p.axes, on = (v: number) => ({ pressed: v > 0.3, value: v }), b = p.buttons, pull = (v: number) => on(v === 0 ? 0 : (v + 1) / 2); // a trigger rests at -1, but reads 0 until it is first touched
  return { timestamp: p.timestamp, axes: [lx, ly, rx, ry], buttons: [b[0], b[1], b[2], b[3], b[4], b[5], pull(lt), pull(rt), b[6], b[7], b[9], b[10] ?? on(0), on(Math.max(0, -dy)), on(Math.max(0, dy)), on(Math.max(0, -dx)), on(Math.max(0, dx))] };
}
/** The command that lets a browser from the Linux app store see gamepads, or null where that is not the trouble. */
export function permit(agent: string, brave = false) {
  if (!/Linux/.test(agent) || /Android/.test(agent)) return null;
  const app = brave ? 'com.brave.Browser' : /Edg\//.test(agent) ? 'com.microsoft.Edge' : /Firefox\//.test(agent) ? 'org.mozilla.firefox' : 'com.google.Chrome';
  return `flatpak --user override --filesystem=/run/udev:ro ${app}`;
}
export type Press = 'bail' | 'retry' | 'copy' | 'menu' | 'select' | 'up' | 'down' | 'left' | 'right';

/** A stick's reading with the slack in the middle taken out. */
const stick = (v = 0) => clamp((Math.abs(v) - 0.18) / 0.77, 0, 1) * Math.sign(v);
const stronger = (a: number, b: number) => (Math.abs(b) > Math.abs(a) ? b : a);

/** Keyboard and gamepad. `press` is called once for each button that is not held for a while. */
export class Input {
  /** What was used last, for the hints on screen. */
  device: 'keys' | 'pad' = 'keys';
  private held = new Set<string>();
  private down = new Set<string>();
  private last = '';

  constructor(private playing: () => boolean, private press: (p: Press) => void) {
    addEventListener('keydown', (e) => {
      this.last = e.code; if (!playing() || e.metaKey || !OURS.has(e.code) || (e.code === 'Tab' && (e.altKey || e.ctrlKey))) return;
      e.preventDefault(); // Ctrl is the brake, so Ctrl+S must not save the page
      if (e.repeat) return;
      this.device = 'keys'; this.held.add(e.code);
      if (e.code === 'KeyE') press('bail'); else if (e.code === 'KeyR' || e.code === 'Enter') press('retry'); else if (e.code === 'KeyC' || e.code === 'Tab') press('copy'); else if (e.code === 'Escape') press('menu'); // Tab is what a Steam Deck's View button sends in desktop mode
    });
    addEventListener('keyup', (e) => { if (this.held.delete(e.code)) e.preventDefault(); }); // a lone Alt would open the browser's menu
    addEventListener('blur', () => this.clear());
    // Braking while standing up is Ctrl+W, which closes the tab. In full screen the game may keep it (Chrome, Edge); otherwise the browser asks first.
    addEventListener('beforeunload', (e) => { if (playing() && KEYS.brake.some((k) => this.held.has(k))) e.preventDefault(); this.clear(); });
  }
  clear() { this.held.clear(); }

  /** The pad that moved last: a Steam Deck can list its own controls and Steam's copy of them, and only one of the two is live. */
  private pad() { return this.pads().map(standard).filter((p) => p !== null).reduce<Reading | null>((a, b) => (a && (a.timestamp ?? 0) >= (b.timestamp ?? 0) ? a : b), null); }
  private pads() { return [...(navigator.getGamepads?.() ?? [])].filter((p): p is Gamepad => p?.connected === true); }

  get found() { return this.pads().length > 0; }

  /** For the menu: whether the browser passes on a gamepad, with live readings that show it is analog. */
  status() {
    const p = this.pad(), n = (v = 0) => Math.abs(v).toFixed(2);
    if (p) return `Gamepad found. Stick ${n(stronger(p.axes[0], p.axes[1]))}, triggers ${n(p.buttons[PAD.brake]?.value)} and ${n(p.buttons[PAD.power]?.value)}`;
    return this.pads().length ? 'Gamepad found, but the browser does not know its layout' : `No gamepad seen yet. ${this.last ? `Last key: ${this.last}` : 'Press a button on it'}`;
  }

  /** Once a frame: buttons that count when they go down. */
  poll() {
    const p = this.pad(), now = new Set<string>(); if (!p) { this.down.clear(); return; }
    for (const [name, i] of Object.entries(PAD)) if (p.buttons[i]?.pressed) now.add(name);
    const x = stick(p.axes[0]), y = stick(p.axes[1]);
    if (!this.playing()) { if (y < -0.6) now.add('up'); if (y > 0.6) now.add('down'); if (x < -0.6) now.add('left'); if (x > 0.6) now.add('right'); }
    if (now.size || x || y) this.device = 'pad';
    const fresh = [...now].filter((n) => !this.down.has(n)); this.down = now;
    for (const n of fresh) {
      if (n === 'menu') this.press('menu');
      else if (this.playing()) { if (n === 'b') this.press('bail'); else if (n === 'y') this.press('retry'); else if (n === 'view') this.press('copy'); }
      else if (n === 'a') this.press('select');
      else if (n === 'up' || n === 'down' || n === 'left' || n === 'right') this.press(n);
    }
  }

  read(): Omit<Controls, 'eject'> {
    const on = (k: keyof typeof KEYS) => (KEYS[k].some((c) => this.held.has(c)) ? 1 : 0), p = this.pad(), button = (i: number) => p?.buttons[i]?.value ?? 0;
    const pull = button(PAD.power), power = pull > 0.05 ? pull : 0, slow = button(PAD.brake), key = on('power');
    const lean = stronger(stick(p?.axes[0]), button(PAD.right) - button(PAD.left)), stance = stronger(stronger(-stick(p?.axes[1]), -stick(p?.axes[3])), button(PAD.up) - button(PAD.down));
    return { throttle: Math.max(key, power), analog: !key && power > 0, brake: Math.max(on('brake'), slow > 0.05 ? slow : 0), lean: clamp(on('forward') - on('back') + lean, -1, 1), stance: clamp(on('up') - on('down') + stance, -1, 1) };
  }
}

/** The line of hints at the bottom of the screen. */
export function hints({ does, engine }: VehicleSpec, device: Input['device']) {
  const pad = device === 'pad', name = pad ? { power: 'RT', brake: 'LT', lean: 'Stick left / right', up: 'Stick up', down: 'Stick down' } : { power: 'Shift, Space or Alt', brake: 'Ctrl', lean: 'A / D', up: 'W', down: 'S' };
  const kick = engine.kick && pad ? { power: does.power?.replace(/:.*/, ': pull further for a harder one') } : {}, what = { ...does, ...kick };
  const lines = (['power', 'brake', 'lean', 'up', 'down'] as const).filter((k) => what[k]).map((k) => `${name[k]} ${what[k]}`);
  return [...lines, ...(pad ? ['B bail out', 'Y retry', 'View button copies your position', 'Menu button for the menu'] : ['E bail out', 'R retry', 'C copies your position', 'Esc menu'])].join(' · ');
}
