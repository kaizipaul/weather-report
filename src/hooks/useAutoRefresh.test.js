import { vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import useAutoRefresh, { REFRESH_MS } from './useAutoRefresh';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

const setHidden = (hidden) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

test('refreshes on every interval while visible', () => {
  const refresh = vi.fn();
  renderHook(() => useAutoRefresh(refresh));
  vi.advanceTimersByTime(REFRESH_MS * 2);
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('pauses while hidden and catches up when the tab returns', () => {
  const refresh = vi.fn();
  renderHook(() => useAutoRefresh(refresh));
  setHidden(true);
  vi.advanceTimersByTime(REFRESH_MS * 3);
  expect(refresh).not.toHaveBeenCalled();
  setHidden(false);
  expect(refresh).toHaveBeenCalledTimes(1);
});
