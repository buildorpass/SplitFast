import { useEffect, useRef, useState } from "react";

/**
 * Animates a number towards its new value over ~200ms.
 *
 * Hand-rolled on requestAnimationFrame rather than pulling in an animation
 * library for one effect. Eases out, no spring and no overshoot.
 */
export function useCountUp(target: number, durationMs = 200): number {
  const [display, setDisplay] = useState(target);
  const fromRef = useRef(target);
  const frameRef = useRef<number | null>(null);

  useEffect(() => {
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    const from = fromRef.current;
    if (from === target || reduceMotion) {
      fromRef.current = target;
      setDisplay(target);
      return;
    }

    const startedAt = performance.now();

    const step = (now: number) => {
      const elapsed = now - startedAt;
      const progress = Math.min(elapsed / durationMs, 1);
      // easeOutCubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const value = Math.round(from + (target - from) * eased);
      setDisplay(value);

      if (progress < 1) {
        frameRef.current = requestAnimationFrame(step);
      } else {
        fromRef.current = target;
      }
    };

    frameRef.current = requestAnimationFrame(step);

    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
      // Land on the target so an interrupted animation never leaves a stale
      // number on screen.
      fromRef.current = target;
    };
  }, [target, durationMs]);

  return display;
}
