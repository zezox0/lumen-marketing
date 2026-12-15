import { useEffect, useState } from 'react';

const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Counts from zero to `value` once, when it first appears. `format` turns the number into text. */
export function CountUp({ value, format = String }) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(() => (still() ? target : 0));
  useEffect(() => {
    if (still()) { setShown(target); return undefined; }
    let frame;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / 450);
      setShown(t === 1 ? target : Math.round(target * (1 - (1 - t) ** 3)));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target]);
  return <span className="tabular-nums">{format(shown)}</span>;
}
