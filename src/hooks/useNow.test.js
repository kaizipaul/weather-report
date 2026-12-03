import { vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import useNow from './useNow';

test('ticks on its interval', () => {
  vi.useFakeTimers();
  const { result } = renderHook(() => useNow(1000));
  const first = result.current;
  act(() => { vi.advanceTimersByTime(3000); });
  expect(result.current - first).toBeGreaterThanOrEqual(3000);
  vi.useRealTimers();
});
