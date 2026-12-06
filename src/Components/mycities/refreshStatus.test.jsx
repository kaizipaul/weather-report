import React from 'react';
import { act, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { vi } from 'vitest';
import RefreshStatus, { SPELLED_MS, age, ageInFull } from './refreshStatus';

const MIN = 60000;

describe('age', () => {
  it('is short: just now, minutes, hours, days', () => {
    expect(age(20000)).toBe('just now');
    expect(age(2 * MIN)).toBe('2 min');
    expect(age(65 * MIN)).toBe('1 hr');
    expect(age(25 * 60 * MIN)).toBe('1 day');
    expect(age(50 * 60 * MIN)).toBe('2 days');
  });

  it('spells it out for screen readers', () => {
    expect(ageInFull(0)).toBe('Updated just now');
    expect(ageInFull(2 * MIN)).toBe('Updated 2 min ago');
  });
});

describe('RefreshStatus', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('says Updated, then folds it away after a few seconds', () => {
    const store = configureStore({
      reducer: { cities: () => ({ weather: { 1: { updatedAt: Date.now() } } }) },
    });
    const { container } = render(<Provider store={store}><RefreshStatus /></Provider>);
    const status = container.querySelector('.refresh-status');
    expect(status).toHaveAttribute('data-spelled');
    expect(screen.getByText('Updated just now')).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(SPELLED_MS); });
    expect(status).not.toHaveAttribute('data-spelled');
  });
});
