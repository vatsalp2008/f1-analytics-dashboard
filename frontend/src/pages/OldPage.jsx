import { Link } from 'react-router-dom';
import '../styles/rosso.css';

/** Keeps the old look, and a way back, around the pages that haven't been rebuilt yet. */
export default function OldPage({ children }) {
  return (
    <div className="rosso">
      <header className="old-bar"><div className="wrap"><Link className="wide" to="/">F1 Analytics</Link></div></header>
      {children}
    </div>
  );
}
