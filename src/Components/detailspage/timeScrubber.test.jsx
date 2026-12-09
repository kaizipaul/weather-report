import React from 'react';
import {
  act, fireEvent, render, screen,
} from '@testing-library/react';
import {
  afterEach, beforeEach, vi,
} from 'vitest';
import TimeScrubber from './timeScrubber';

const T0 = Date.UTC(2026, 11, 8, 17) / 1000;
const hours = Array.from({ length: 24 }, (_, i) => ({
  epoch: T0 + i * 3600, temp: 7 + (i % 5), code: 1000, isDay: i >= 15 && i <= 22,
}));
const events = [
  { kind: 'sunrise', epoch: T0 + (14 * 60 + 52) * 60 },
  { kind: 'sunset', epoch: T0 + (22 * 60 + 51) * 60 },
];

const scrubber = () => render(
  <TimeScrubber
    hours={hours}
    events={events}
    localTime="2026-12-08 17:10"
    sunrise="07:52"
    sunset="15:51"
  />,
);

describe('TimeScrubber', () => {
  it('starts at now, with the moment read out and no way back needed', () => {
    const { container } = scrubber();
    expect(screen.getByRole('slider', { name: 'Forecast time' })).toBeInTheDocument();
    expect(container.querySelector('.scrubber-read')).toHaveTextContent('Now');
    expect(container.querySelector('.scrubber-time')).toHaveTextContent('Now');
    expect(screen.getByRole('button', { name: 'Back to now' })).toBeDisabled();
  });

  it('pins sunrise and sunset under the window', () => {
    const { container } = scrubber();
    const pins = [...container.querySelectorAll('.scrubber-pin')].map((p) => p.textContent);
    expect(pins).toEqual(['07:52', '15:51']);
  });

  it('reads out a moment past midnight with its weekday, and comes back to now', () => {
    const { container } = scrubber();
    const slider = screen.getByRole('slider', { name: 'Forecast time' });
    fireEvent.change(slider, { target: { value: 8 * 60 } });
    expect(container.querySelector('.scrubber-time')).toHaveTextContent('01:00');
    expect(container.querySelector('.scrubber-read')).toHaveTextContent(/^\S+ 01:00/);
    fireEvent.click(screen.getByRole('button', { name: 'Back to now' }));
    expect(container.querySelector('.scrubber-time')).toHaveTextContent('Now');
  });

  it('opens the loupe while pointed at, and closes it a beat after', () => {
    vi.useFakeTimers();
    try {
      const { container } = scrubber();
      const thumb = container.querySelector('.scrubber-thumb');
      const lens = container.querySelector('.scrubber-lens');
      fireEvent.pointerEnter(lens, { pointerType: 'mouse' });
      expect(thumb).toHaveAttribute('data-open');
      fireEvent.pointerLeave(lens, { pointerType: 'mouse' });
      expect(thumb).toHaveAttribute('data-open');
      act(() => { vi.advanceTimersByTime(300); });
      expect(thumb).not.toHaveAttribute('data-open');
    } finally {
      vi.useRealTimers();
    }
  });

  it('graduates the window every quarter hour, raised while scrubbing', () => {
    const { container } = scrubber();
    const section = container.querySelector('.scrubber');
    const marks = [...container.querySelectorAll('.scrubber-mark')];
    expect(marks).toHaveLength(23 * 4 - 1);
    expect(marks.filter((m) => m.dataset.rank === 'hour')).toHaveLength(22);
    // from 17:00, every third hour by the clock is numbered: 18, 21, 00 … 15
    const labels = [...container.querySelectorAll('.scrubber-mark-label')].map((l) => l.textContent);
    expect(labels).toEqual(['18', '21', '00', '03', '06', '09', '12', '15']);
    expect(section).not.toHaveAttribute('data-scrubbing');
    fireEvent.pointerEnter(container.querySelector('.scrubber-lens'), { pointerType: 'mouse' });
    expect(section).toHaveAttribute('data-scrubbing');
  });

  it('draws the sky behind the thumb out of the way of assistive tech', () => {
    const { container } = scrubber();
    expect(container.querySelector('.scrubber-window')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.scrubber-glass')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('TimeScrubber on an eclipse day', () => {
  // London, 12 August 2026: 91% of the sun covered at 18:13 (clocks in UTC here)
  const E0 = Date.UTC(2026, 7, 12, 9) / 1000;
  const summer = Array.from({ length: 24 }, (_, i) => ({
    epoch: E0 + i * 3600, temp: 18 + (i % 4), code: 1000, isDay: i <= 11 || i >= 20,
  }));
  const eclipseDay = () => render(
    <TimeScrubber
      hours={summer}
      localTime="2026-08-12 09:00"
      sunrise="05:44"
      sunset="20:31"
      lat={51.5}
      lon={-0.13}
    />,
  );

  it('pins the eclipse with how much of the sun goes', async () => {
    const { container } = eclipseDay();
    const pin = await screen.findByText('18:13 · 91%', { selector: '.scrubber-pin' });
    expect(pin.querySelector('svg')).not.toBeNull();
    expect(pin).not.toHaveAttribute('data-lift');
    // at 09:00 the sun is clear; the eclipse plays out under the thumb
    expect(container.querySelector('.scrubber-eclipse')).toBeNull();
  });

  it('plays it out where you scrub: the sun bitten, the share in the readout', async () => {
    const { container } = eclipseDay();
    fireEvent.click(await screen.findByRole('button', { name: /Partial solar eclipse/ }));
    // in the window, and over the cross-hair in the loupe
    expect(container.querySelectorAll('.scrubber-eclipse[data-kind="partial"]')).toHaveLength(2);
    expect(container.querySelector('.scrubber-read-event')).toHaveTextContent('Partial solar eclipse · 91%');
    const slider = screen.getByRole('slider');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(container.querySelector('.scrubber-read-event').textContent).toMatch(/· [1-8]\d%$/);
  });

  it('marks it over the phone rail', async () => {
    const { container } = eclipseDay();
    await screen.findByText('18:13 · 91%', { selector: '.scrubber-pin' });
    const dot = container.querySelector('.scrubber-rail-eclipse');
    expect(dot).toHaveAttribute('data-body', 'sun');
    expect(parseFloat(dot.style.left)).toBeCloseTo(((9 * 60 + 13.2) / (23 * 60)) * 100, 0);
  });

  it('drops its pin to a row of its own when sunset is close by', async () => {
    const { container } = render(
      <TimeScrubber
        hours={summer}
        events={[{ kind: 'sunset', epoch: E0 + (10 * 60 + 30) * 60 }]}
        localTime="2026-08-12 09:00"
        lat={51.5}
        lon={-0.13}
      />,
    );
    const pin = await screen.findByText('18:13 · 91%', { selector: '.scrubber-pin' });
    expect(pin).toHaveAttribute('data-lift');
    expect(container.querySelector('.scrubber-pins')).toHaveAttribute('data-rows', '2');
  });

  it('lands on the peak when a scrub crosses it, and steps on from there', async () => {
    eclipseDay();
    await screen.findByText('18:13 · 91%', { selector: '.scrubber-pin' });
    const slider = screen.getByRole('slider');
    // 09:00 plus 9 hours, then on in steps: 18:10, and the step past the
    // peak (18:13) stops on it
    fireEvent.keyDown(slider, { key: 'PageDown' });
    for (let k = 0; k < 9; k += 1) fireEvent.keyDown(slider, { key: 'PageUp' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider.getAttribute('aria-valuetext')).toMatch(/^18:10, /);
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider.getAttribute('aria-valuetext')).toMatch(/^18:13, /);
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider.getAttribute('aria-valuetext')).toMatch(/^18:15, /);
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(slider.getAttribute('aria-valuetext')).toMatch(/^18:05, /);
  });

  it('jumps to it from the phone row, naming it in the readout and the slider', async () => {
    const { container } = eclipseDay();
    fireEvent.click(await screen.findByRole('button', { name: /Partial solar eclipse/ }));
    expect(container.querySelector('.scrubber-read-event')).toHaveTextContent('Partial solar eclipse');
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toMatch(/^18:1\d, .*partial solar eclipse$/);
  });
});

describe('TimeScrubber playing the day', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'] }));
  afterEach(() => vi.useRealTimers());

  it('plays from now an hour a second; a scrub pauses it, Now stops it', () => {
    const { container } = scrubber();
    fireEvent.click(screen.getByRole('button', { name: 'Play the day' }));
    expect(container.querySelector('.scrubber')).toHaveAttribute('data-playing');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(container.querySelector('.scrubber-time').textContent).toMatch(/^19:/);
    fireEvent.change(screen.getByRole('slider', { name: 'Forecast time' }), { target: { value: 300 } });
    expect(screen.getByRole('button', { name: 'Play the day' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Play the day' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back to now' }));
    expect(container.querySelector('.scrubber')).not.toHaveAttribute('data-playing');
    expect(container.querySelector('.scrubber-time')).toHaveTextContent('Now');
  });
});
