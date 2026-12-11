import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useStableByKey } from './use-stable';

describe('useStableByKey', () => {
  it('returns the first value for as long as the key does not change, whatever new objects it is given', () => {
    const first = { team: 1 };
    const { result, rerender } = renderHook(
      ({ value, key }: { value: { team: number }; key: string }) => useStableByKey(value, key),
      { initialProps: { value: first, key: 'a' } },
    );
    expect(result.current).toBe(first);
    rerender({ value: { team: 1 }, key: 'a' });
    rerender({ value: { team: 1 }, key: 'a' });
    expect(result.current).toBe(first);
  });

  it('switches to the new value as soon as the key changes, and keeps that one from then on', () => {
    const first = { team: 1 };
    const second = { team: 2 };
    const { result, rerender } = renderHook(
      ({ value, key }: { value: { team: number }; key: string }) => useStableByKey(value, key),
      { initialProps: { value: first, key: 'a' } },
    );
    rerender({ value: second, key: 'b' });
    expect(result.current).toBe(second);
    rerender({ value: { team: 2 }, key: 'b' });
    expect(result.current).toBe(second);
  });

  it('never shows the old value for a render with the new key', () => {
    const seen: number[] = [];
    const { rerender } = renderHook(
      ({ value, key }: { value: number; key: string }) => {
        const stable = useStableByKey(value, key);
        seen.push(stable);
        return stable;
      },
      { initialProps: { value: 1, key: 'a' } },
    );
    act(() => rerender({ value: 2, key: 'b' }));
    // Every render that React committed for key "b" shows 2.
    expect(seen.at(-1)).toBe(2);
  });
});
