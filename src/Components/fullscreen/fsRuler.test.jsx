import React, { useState } from 'react';
import {
  act, fireEvent, render, screen,
} from '@testing-library/react';
import PropTypes from 'prop-types';
import {
  afterEach, beforeEach, vi,
} from 'vitest';
import FsRuler, { snapTo } from './fsRuler';
import { buildTimeline } from '../detailspage/timeline';

const T0 = Date.UTC(2026, 11, 8, 17) / 1000;
const hours = Array.from({ length: 25 }, (_, i) => ({
  epoch: T0 + i * 3600, temp: 7 + (i % 5), code: 1000, isDay: i >= 15 && i <= 22,
}));
const events = [
  { kind: 'sunrise', epoch: T0 + (14 * 60 + 52) * 60 },
  { kind: 'sunset', epoch: T0 + (22 * 60 + 51) * 60 },
];
const timeline = buildTimeline(hours, events, '2026-12-08 17:10');

// a partial solar eclipse peaking at 19:33, from 18:50 to 20:20
const eclipse = {
  body: 'sun', kind: 'partial', cover: 0.62, peak: 1, at: 153, from: 110, to: 200,
};

const Ruler = ({ onAt = () => {}, eclipses = [] }) => {
  const [at, setAt] = useState(null);
  return (
    <FsRuler
      timeline={timeline}
      at={at}
      clock="17:10"
      eclipses={eclipses}
      onAt={(v) => { setAt(v); onAt(v); }}
    />
  );
};

Ruler.propTypes = { onAt: PropTypes.func, eclipses: PropTypes.arrayOf(PropTypes.shape({})) };

describe('FsRuler', () => {
  it('folds to the clock at now, with no way back needed', () => {
    const { container } = render(<Ruler />);
    expect(timeline.length).toBe(24 * 60);
    expect(container.querySelector('.fsr-chip')).toHaveTextContent('17:10Now');
    expect(container.querySelector('.fsr')).not.toHaveAttribute('data-open');
    expect(screen.getByRole('button', { name: 'Back to now' })).toBeDisabled();
  });

  it('marks the day with hours, the next day by name, and sunrise and sunset', () => {
    const { container } = render(<Ruler />);
    const labels = [...container.querySelectorAll('.fsr-label')].map((l) => l.textContent);
    expect(labels).toContain('18');
    expect(labels.some((l) => /^[A-Z]{2,}/.test(l))).toBe(true);
    expect(container.querySelectorAll('.fsr-sun')).toHaveLength(2);
    expect(container.querySelectorAll('.fsr-tick')).toHaveLength(24 * 4 + 1);
  });

  it('unrolls when grabbed, and a drag moves the tape: left goes later', () => {
    const onAt = vi.fn();
    const { container } = render(<Ruler onAt={onAt} />);
    const ruler = container.querySelector('.fsr');
    fireEvent.pointerDown(ruler, { button: 0, clientX: 500 });
    expect(ruler).toHaveAttribute('data-open');
    // 44 px an hour: 88 px to the left is two hours on
    fireEvent.pointerMove(window, { clientX: 412 });
    expect(onAt).toHaveBeenLastCalledWith(timeline.now + 120);
    expect(container.querySelector('.fsr-chip')).toHaveTextContent('19:10Today');
    expect(screen.getByRole('button', { name: 'Back to now' })).toBeEnabled();
    expect(container.querySelector('.fsr-now')).toHaveAttribute('data-shown');
    expect(ruler).toHaveClass('fs-surface');
    fireEvent.pointerUp(window);
  });

  it('stops at the ends of the day', () => {
    const onAt = vi.fn();
    const { container } = render(<Ruler onAt={onAt} />);
    fireEvent.pointerDown(container.querySelector('.fsr'), { button: 0, clientX: 500 });
    fireEvent.pointerMove(window, { clientX: 2000 });
    expect(onAt).toHaveBeenLastCalledWith(0);
    fireEvent.pointerMove(window, { clientX: -2000 });
    expect(onAt).toHaveBeenLastCalledWith(timeline.length);
    fireEvent.pointerUp(window);
  });

  it('steps by keys, and Now goes back', () => {
    const { container } = render(<Ruler />);
    const slider = screen.getByRole('slider', { name: 'Scrub the day' });
    act(() => slider.focus());
    fireEvent.keyDown(slider, { key: 'PageUp' });
    expect(slider).toHaveAttribute('aria-valuetext', expect.stringMatching(/^18:1\d, \d+ degrees/));
    fireEvent.click(screen.getByRole('button', { name: 'Back to now' }));
    expect(container.querySelector('.fsr-chip')).toHaveTextContent('17:10Now');
  });

  it('folds back up a moment after it is let go', () => {
    vi.useFakeTimers();
    const { container } = render(<Ruler />);
    const ruler = container.querySelector('.fsr');
    fireEvent.pointerDown(ruler, { button: 0, clientX: 500 });
    fireEvent.pointerUp(window);
    expect(ruler).toHaveAttribute('data-open');
    act(() => vi.advanceTimersByTime(2500));
    expect(ruler).not.toHaveAttribute('data-open');
    vi.useRealTimers();
  });

  describe('with an eclipse', () => {
    it('lands a step or flick across the peak on it, and lets a step off it go', () => {
      expect(snapTo([eclipse], 140, 170)).toBe(153);
      expect(snapTo([eclipse], 140, 152)).toBe(153);
      expect(snapTo([eclipse], 140, 150)).toBe(150);
      expect(snapTo([eclipse], 153, 158)).toBe(158);
    });

    it('holds a drag within the detent', () => {
      expect(snapTo([eclipse], 140, 145, 10)).toBe(153);
      expect(snapTo([eclipse], 153, 162, 10)).toBe(153);
      expect(snapTo([eclipse], 153, 164, 10)).toBe(164);
    });

    it('pins it on the tape with its share, and names it at the needle', () => {
      const onAt = vi.fn();
      const { container } = render(<Ruler eclipses={[eclipse]} onAt={onAt} />);
      const pin = container.querySelector('.fsr-eclipse');
      expect(pin).toHaveTextContent('62%');
      expect(pin).not.toHaveAttribute('data-covered');
      expect(container.querySelector('.fsr-eclipse-span')).toBeInTheDocument();

      const ruler = container.querySelector('.fsr');
      fireEvent.pointerDown(ruler, { button: 0, clientX: 500 });
      // 140 minutes on: short of the peak, inside the detent
      fireEvent.pointerMove(window, { clientX: 500 - 140 * (44 / 60) });
      expect(onAt).toHaveBeenLastCalledWith(153);
      expect(ruler).toHaveAttribute('data-eclipse', 'sun');
      expect(pin).toHaveAttribute('data-covered');
      expect(screen.getByRole('slider', { name: 'Scrub the day' }))
        .toHaveAttribute('aria-valuetext', expect.stringMatching(/partial solar eclipse$/));
      fireEvent.pointerUp(window);
    });
  });
});

describe('FsRuler playing the day', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] }));
  afterEach(() => vi.useRealTimers());

  it('plays from the chip, unrolled while it runs; Space and a grab pause it', () => {
    const onAt = vi.fn();
    const { container } = render(<Ruler onAt={onAt} />);
    const ruler = container.querySelector('.fsr');
    fireEvent.click(screen.getByRole('button', { name: 'Play the day' }));
    expect(ruler).toHaveAttribute('data-playing');
    expect(ruler).toHaveAttribute('data-open');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(onAt.mock.calls.at(-1)[0]).toBeGreaterThan(100);
    fireEvent.keyDown(window, { code: 'Space' });
    expect(ruler).not.toHaveAttribute('data-playing');
    fireEvent.keyDown(window, { code: 'Space' });
    expect(ruler).toHaveAttribute('data-playing');
    fireEvent.pointerDown(ruler, { button: 0, clientX: 300 });
    expect(ruler).not.toHaveAttribute('data-playing');
    fireEvent.pointerUp(window);
  });

  it('keeps a press on Play from grabbing the tape, and Now stops it', () => {
    const { container } = render(<Ruler />);
    const play = screen.getByRole('button', { name: 'Play the day' });
    fireEvent.pointerDown(play, { button: 0, clientX: 10 });
    expect(container.querySelector('.fsr')).not.toHaveAttribute('data-dragging');
    fireEvent.click(play);
    act(() => { vi.advanceTimersByTime(1000); });
    fireEvent.click(screen.getByRole('button', { name: 'Back to now' }));
    expect(container.querySelector('.fsr')).not.toHaveAttribute('data-playing');
    expect(container.querySelector('.fsr-chip')).toHaveTextContent('17:10Now');
  });
});
