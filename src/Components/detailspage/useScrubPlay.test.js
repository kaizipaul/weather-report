import { act, renderHook } from '@testing-library/react';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import useScrubPlay, { paceAt } from './useScrubPlay';
import settings from '../../lib/settings';

const setup = (props = {}) => {
  const onAt = vi.fn();
  const hook = renderHook((p) => useScrubPlay({
    value: 100, length: 1440, now: 100, eclipses: [], onAt, ...p,
  }), { initialProps: props });
  return { onAt, ...hook };
};
const last = (fn) => fn.mock.calls.at(-1)?.[0];
const run = (ms) => act(() => { vi.advanceTimersByTime(ms); });

describe('useScrubPlay', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'setInterval', 'clearInterval', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'] });
    settings.scrubPace.set('normal');
  });
  afterEach(() => {
    vi.useRealTimers();
    window.matchMedia = undefined;
  });

  it('plays an hour a second at normal speed, then stops at the end', () => {
    const { onAt, result } = setup();
    act(() => result.current.play());
    expect(result.current.playing).toBe(true);
    run(2000);
    expect(last(onAt)).toBeGreaterThan(210);
    expect(last(onAt)).toBeLessThan(230);
    run(30000);
    expect(last(onAt)).toBe(1440);
    expect(result.current.playing).toBe(false);
  });

  it('pauses where it is, and toggles', () => {
    const { onAt, result } = setup();
    act(() => result.current.toggle());
    run(1000);
    act(() => result.current.toggle());
    const held = last(onAt);
    run(3000);
    expect(last(onAt)).toBe(held);
    expect(result.current.playing).toBe(false);
  });

  it('follows the Playback speed setting', () => {
    settings.scrubPace.set('slow');
    const { onAt, result } = setup();
    act(() => result.current.play());
    run(2000);
    expect(last(onAt)).toBeLessThan(170);
  });

  it('starts over from now when played at the end of the day', () => {
    const { onAt, result } = setup({ value: 1440 });
    act(() => result.current.play());
    run(1000);
    expect(last(onAt)).toBeLessThan(200);
  });

  it('steps an hour at a time with reduced motion', () => {
    window.matchMedia = () => ({ matches: true });
    const { onAt, result } = setup({ value: 130 });
    act(() => result.current.play());
    run(1000);
    expect(last(onAt)).toBe(180);
    run(1000);
    expect(last(onAt)).toBe(240);
  });

  it('crawls through an eclipse peak', () => {
    const eclipses = [{ at: 600 }];
    expect(paceAt(590, eclipses)).toBeLessThan(0.5);
    expect(paceAt(700, eclipses)).toBe(1);
  });
});
