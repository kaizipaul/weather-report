import React from 'react';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import MoonCard, { fullNote } from './moonCard';
import { rulerDays } from './moonDrawer';
import { dayOf, timeOf } from './moonFormat';

// (jsdom has none; the drawer watches its own size)
window.ResizeObserver ??= function ResizeObserver() {
  return { observe() {}, unobserve() {}, disconnect() {} };
};

const DAR = { lat: -6.7745, lon: 39.284, utcOffset: 180 };
const TONIGHT = Date.UTC(2026, 11, 12, 18);

describe('MoonCard', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(TONIGHT);
  });
  afterEach(() => vi.useRealTimers());

  it("shows tonight's moon and what is coming", () => {
    render(<MoonCard place="Dar es Salaam" lat={DAR.lat} lon={DAR.lon} utcOffset={DAR.utcOffset} />);
    const card = screen.getByRole('button', { name: /Moon: Waxing crescent, \d+% lit/ });
    expect(card).toHaveTextContent(/Full in 12 days · a supermoon/);
    expect(card).toHaveTextContent(/Rise \d\d:\d\d/);
  });

  it('opens the drawer with the facts and the day ruler', () => {
    render(<MoonCard place="Dar es Salaam" lat={DAR.lat} lon={DAR.lon} utcOffset={DAR.utcOffset} />);
    fireEvent.click(screen.getByRole('button', { name: /Show moon details/ }));
    expect(screen.getByText('Moonrise')).toBeInTheDocument();
    expect(screen.getByText(/Dar es Salaam · Tonight/)).toBeInTheDocument();
    const day = screen.getByRole('slider', { name: 'Day' });
    fireEvent.change(day, { target: { value: '12' } });
    expect(screen.getAllByText('Supermoon').length).toBeGreaterThan(0);
    expect(screen.getByRole('button', { name: 'Today' })).toBeInTheDocument();
  });
});

describe('fullNote', () => {
  it('says what tonight is, or how long to the full moon', () => {
    const base = {
      name: 'Waxing gibbous', supermoon: false, superFull: false,
    };
    const now = Date.UTC(2026, 0, 1, 12);
    expect(fullNote({ ...base, nextFull: now + 3 * 864e5 }, now)).toBe('Full in 3 days');
    expect(fullNote({ ...base, nextFull: now + 864e5 }, now)).toBe('Full tomorrow');
    expect(fullNote({ ...base, name: 'Full moon', supermoon: true }, now)).toBe('A supermoon tonight');
  });
});

describe('rulerDays', () => {
  it('labels a fortnight either way and marks the quarters', () => {
    const { days, marks } = rulerDays(TONIGHT, 180);
    expect(days).toHaveLength(29);
    expect(days[14].label).toBe('TODAY');
    // first quarter (17-18 Dec) and full (24 Dec) ahead; new (9 Dec) behind
    expect(marks.map((m) => m.quarter)).toEqual(expect.arrayContaining([0, 1, 2]));
    const full = marks.find((m) => m.quarter === 2);
    expect(full.at).toBeGreaterThan(11);
    expect(full.at).toBeLessThan(12.5);
  });
});

describe('moonFormat', () => {
  it("writes the city's own times and days", () => {
    expect(timeOf(Date.UTC(2026, 11, 12, 18, 30), 180)).toBe('21:30');
    expect(timeOf(null)).toBe('—');
    expect(dayOf(TONIGHT + 864e5, TONIGHT, 180)).toBe('Tomorrow');
  });
});
