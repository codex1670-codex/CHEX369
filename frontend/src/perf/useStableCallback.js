import { useCallback, useRef } from 'react';

/**
 * A function whose identity never changes but which always calls the LATEST version passed in.
 * Lets a parent hand inline arrow functions to memoised children without breaking memoisation
 * (and without stale-closure bugs, because the ref is refreshed on every render).
 */
export function useStableCallback(fn) {
  const ref = useRef(fn);
  ref.current = fn;
  return useCallback((...args) => ref.current?.(...args), []);
}
