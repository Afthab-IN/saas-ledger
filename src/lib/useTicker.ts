import { useLayoutEffect, useRef } from 'react';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Rolls a printed figure from its old value to its new one, like an adding machine. Writes straight to
 * the element so React does not re-render every frame.
 */
export function useTicker(value: number, format: (n: number) => string) {
  const ref = useRef<HTMLSpanElement>(null);
  const shown = useRef(value);
  const fmt = useRef(format);
  fmt.current = format;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    if (from === value || reduced()) {
      shown.current = value;
      el.textContent = fmt.current(value);
      return;
    }
    const start = performance.now();
    const ms = 420;
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / ms);
      const eased = 1 - Math.pow(1 - t, 3);
      const v = Math.round(from + (value - from) * eased);
      shown.current = v;
      el.textContent = fmt.current(v);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);

  return ref;
}
