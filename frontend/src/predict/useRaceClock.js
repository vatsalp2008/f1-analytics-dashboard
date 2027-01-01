import { useEffect, useRef, useState } from 'react';
import { raceAfter, raceLength } from './laps';

const LONGEST = 0.1; // seconds a frame may take it on: it waits while the page is hidden

/**
 * Run a whole race of so many laps in ten seconds or so, whenever `on`: {phase, lit, lap}, as raceAfter() says, and skip().
 * With `still` it's over at once.
 */
export function useRaceClock(on, laps, still) {
  const [now, setNow] = useState(() => raceAfter(0, laps));
  const seconds = useRef(0);
  useEffect(() => {
    if (!on) return undefined;
    seconds.current = still ? raceLength(laps) : 0;
    let before = performance.now();
    let frame = 0;
    const tick = (time) => {
      seconds.current += Math.min(LONGEST, (time - before) / 1000);
      before = time;
      const next = raceAfter(seconds.current, laps);
      setNow((was) => (was.phase === next.phase && was.lit === next.lit && was.lap === next.lap ? was : next));
      if (next.phase !== 'flag') frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      setNow(raceAfter(0, laps));
    };
  }, [on, laps, still]);
  return { ...now, skip: () => { seconds.current = raceLength(laps); } };
}
