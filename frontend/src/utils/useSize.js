import { useEffect, useState } from 'react';

/** An element's size inside its padding, {width, height} in whole pixels, as it changes. 0 by 0 until it has been measured. */
export function useSize(ref) {
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const watcher = new ResizeObserver(([e]) => setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) }));
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, [ref]);
  return size;
}
