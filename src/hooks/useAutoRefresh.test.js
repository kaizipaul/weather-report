import { renderHook } from '@testing-library/react';
import useAutoRefresh, { REFRESH_MS } from './useAutoRefresh';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const setHidden = (hidden) => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

test('refreshes on every interval while visible', () => {
  const refresh = jest.fn();
  renderHook(() => useAutoRefresh(refresh));
  jest.advanceTimersByTime(REFRESH_MS * 2);
  expect(refresh).toHaveBeenCalledTimes(2);
});

test('pauses while hidden and catches up when the tab returns', () => {
  const refresh = jest.fn();
  renderHook(() => useAutoRefresh(refresh));
  setHidden(true);
  jest.advanceTimersByTime(REFRESH_MS * 3);
  expect(refresh).not.toHaveBeenCalled();
  setHidden(false);
  expect(refresh).toHaveBeenCalledTimes(1);
});
