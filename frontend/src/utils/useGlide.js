import { useEffect, useRef, useState } from 'react';

const TIME = 700; // milliseconds
const ease = (x) => 1 - (1 - x) ** 3;

/**
 * Numbers that glide to what they become instead of jumping there. `numbers` is a list that is only a new one when
 * something in it changed, and always as long. If it changes again on the way, they go on from where they are.
 */
export function useGlide(numbers, still) {
  const [shown, setShown] = useState(numbers);
  const now = useRef(numbers);
  useEffect(() => {
    if (still || now.current === numbers) return undefined;
    const from = now.current;
    let [frame, began] = [0, null];
    const step = (time) => {
      began ??= time;
      const done = Math.min(1, (time - began) / TIME);
      now.current = done === 1 ? numbers : numbers.map((to, i) => from[i] + (to - from[i]) * ease(done));
      setShown(now.current);
      if (done < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [numbers, still]);
  return still ? numbers : shown;
}
