/** A circuit outline from the exported season/race data (200x200 viewBox). */
export default function CircuitOutline({ circuit, soft = false, label, className = '' }) {
  if (!circuit?.d) return null;
  return (
    <svg viewBox="0 0 200 200" className={className} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path className={`outline-path${soft ? ' soft' : ''}`} pathLength="1" d={circuit.d} />
    </svg>
  );
}
