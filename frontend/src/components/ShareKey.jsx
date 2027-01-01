import { useEffect, useState } from 'react';
import { Link2 } from './Icons';

/** Copies what `text()` gives, and says so. `what` is where the link in it leads: "this moment". Without children it's only an icon. */
export default function ShareKey({ text, what, children }) {
  const [said, setSaid] = useState('');
  useEffect(() => {
    if (!said) return undefined;
    const timer = setTimeout(() => setSaid(''), 2600);
    return () => clearTimeout(timer);
  }, [said]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setSaid(`Link to ${what} copied`);
    } catch {
      setSaid('The link couldn’t be copied');
    }
  };
  const label = `Copy a link to ${what}`;
  return (
    <span className="share">
      <button type="button" className={children ? 'key' : 'key icon'} aria-label={children ? undefined : label} title={label} onClick={copy}><Link2 />{children}</button>
      <span className="said" role="status">{said}</span>
    </span>
  );
}
