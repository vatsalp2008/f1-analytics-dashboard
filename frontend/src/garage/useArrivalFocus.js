import { useEffect, useRef } from 'react';

let firstPage = true;

/**
 * Put this ref on a page's heading. When the visitor moves to the page from inside
 * the site, focus follows them there, so the keyboard and screen readers don't stay
 * behind on a button that has gone. The very first page keeps the browser's own focus.
 */
export function useArrivalFocus() {
  const ref = useRef(null);
  useEffect(() => {
    if (!firstPage) ref.current?.focus({ preventScroll: true });
    firstPage = false;
  }, []);
  return ref;
}
