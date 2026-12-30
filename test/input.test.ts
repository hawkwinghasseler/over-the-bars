import { describe, expect, it } from 'vitest';
import { permit, standard } from '../src/input';

const button = (value = 0) => ({ pressed: value > 0.5, value });
describe('a gamepad the browser does not know the layout of', () => {
  const raw = (axes: number[], down: number[] = []) => standard({ mapping: '', axes, buttons: Array.from({ length: 11 }, (_, i) => button(down.includes(i) ? 1 : 0)) })!;
  it('is read as the Xbox pad Steam pretends to be', () => {
    const p = raw([0.5, -0.4, 1, 0.1, 0.2, 0, -1, 0], [0, 7]);
    expect(p.axes).toEqual([0.5, -0.4, 0.1, 0.2]); expect(p.buttons[6].value).toBe(1); expect(p.buttons[0].pressed).toBe(true); expect(p.buttons[9].pressed).toBe(true); expect(p.buttons[14].pressed).toBe(true); expect(p.buttons[15].pressed).toBe(false);
  });
  it('has its triggers at rest, touched yet or not', () => { expect(raw([0, 0, 0, 0, 0, 0, 0, 0]).buttons[7].value).toBe(0); expect(raw([0, 0, -1, 0, 0, -1, 0, 0]).buttons[7].value).toBe(0); });
  it('is left alone if it has too few controls to be one', () => expect(standard({ mapping: '', axes: [0, 0], buttons: [button()] })).toBe(null));
});
it('the menu names the right browser in the command for a Steam Deck, and says nothing elsewhere', () => {
  const linux = 'Mozilla/5.0 (X11; Linux x86_64) ';
  expect(permit(`${linux}AppleWebKit/537.36 Chrome/150.0 Safari/537.36`)).toContain('com.google.Chrome'); expect(permit(`${linux}AppleWebKit/537.36 Chrome/150.0 Safari/537.36 Edg/150.0`)).toContain('com.microsoft.Edge');
  expect(permit('Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0')).toContain('org.mozilla.firefox'); expect(permit(linux, true)).toContain('com.brave.Browser');
  expect(permit('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/150.0')).toBe(null); expect(permit('Mozilla/5.0 (Linux; Android 16) Chrome/150.0')).toBe(null);
});
