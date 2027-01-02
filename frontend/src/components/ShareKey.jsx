import { useEffect, useState } from 'react';
import { Link2 } from './Icons';

/** Copies what `text()` gives, and says so. For a link, `what` is where it leads: "this moment". Without children it's only an icon. */
export default function ShareKey({ text, what, label = `Copy a link to ${what}`, done = `Link to ${what} copied`, failed = 'The link couldn’t be copied', children }) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return undefined;
    const timer = setTimeout(() => setSaid(''), 2600);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setSaid(done);
    } catch {
      setSaid(failed);
    }
  };
  return (
    <span className="share">
      <button type="button" className={children ? 'key' : 'key icon'} aria-label={children ? undefined : label} title={label} onClick={copy}><Link2 />{children}</button>
      <span className="said" role="status">{said}</span>
    </span>
  );
}
