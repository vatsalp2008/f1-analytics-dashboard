/** Up or down so many places. With none, a dash, or nothing at all if it's `quiet`. */
export default function Moved({ by, quiet = false }) {
  const up = by > 0;
  return (
    <span className="moved" data-way={up ? 'up' : by < 0 ? 'down' : undefined}>
      {by ? <><span aria-hidden="true">{up ? '▲' : '▼'}</span><span className="visually-hidden">{up ? 'up' : 'down'} </span>{Math.abs(by)}</> : quiet ? null : '–'}
    </span>
  );
}
