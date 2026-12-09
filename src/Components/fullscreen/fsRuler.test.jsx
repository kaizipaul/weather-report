import React, { useState } from 'react';
import {
  act, fireEvent, render, screen,
} from '@testing-library/react';
import PropTypes from 'prop-types';
import { vi } from 'vitest';
import FsRuler from './fsRuler';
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

const Ruler = ({ onAt = () => {} }) => {
  const [at, setAt] = useState(null);
  return (
    <FsRuler
      timeline={timeline}
      at={at}
      clock="17:10"
      onAt={(v) => { setAt(v); onAt(v); }}
    />
  );
};

Ruler.propTypes = { onAt: PropTypes.func };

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
});
