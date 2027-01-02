/** Small icons, drawn in the text colour. */
const stroke = { viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const solid = { viewBox: '0 0 20 20', fill: 'currentColor', 'aria-hidden': true };

export const ArrowRight = () => <svg {...stroke}><path d="M3 10h13M11 4.5 16.5 10 11 15.5" /></svg>;
export const ChevronDown = () => <svg {...stroke}><path d="m5 7.5 5 5 5-5" /></svg>;
export const Play = () => <svg {...solid}><path d="M5 2.8v14.4a.8.8 0 0 0 1.2.7l11.6-7.2a.8.8 0 0 0 0-1.4L6.2 2.1A.8.8 0 0 0 5 2.8Z" /></svg>;
export const Pause = () => <svg {...solid}><path d="M4 3.2c0-.7.5-1.2 1.2-1.2h1.6C7.5 2 8 2.5 8 3.2v13.6c0 .7-.5 1.2-1.2 1.2H5.2C4.5 18 4 17.5 4 16.8ZM12 3.2c0-.7.5-1.2 1.2-1.2h1.6c.7 0 1.2.5 1.2 1.2v13.6c0 .7-.5 1.2-1.2 1.2h-1.6c-.7 0-1.2-.5-1.2-1.2Z" /></svg>;
export const Back10 = () => <svg {...stroke} viewBox="0 0 24 24" strokeWidth={2}><path d="M4.2 7.5A9 9 0 1 1 3 12M4 3v4.8h4.8" /><text x="12.2" y="15.6" textAnchor="middle" fontSize="9" fontWeight="800" fill="currentColor" stroke="none">10</text></svg>;
export const Forward10 = () => <svg {...stroke} viewBox="0 0 24 24" strokeWidth={2}><path d="M19.8 7.5A9 9 0 1 0 21 12M20 3v4.8h-4.8" /><text x="11.8" y="15.6" textAnchor="middle" fontSize="9" fontWeight="800" fill="currentColor" stroke="none">10</text></svg>;
export const Link2 = () => <svg {...stroke}><path d="m8.2 11.8 3.6-3.6M9 5.6l1.7-1.7a3.8 3.8 0 0 1 5.4 5.4L14.4 11M11 14.4l-1.7 1.7a3.8 3.8 0 0 1-5.4-5.4L5.6 9" /></svg>;
export const Keyboard = () => <svg {...stroke} strokeWidth={1.8}><path d="M3.5 5h13A1.5 1.5 0 0 1 18 6.5v7a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 2 13.5v-7A1.5 1.5 0 0 1 3.5 5ZM5.5 8.3h.01M8.5 8.3h.01M11.5 8.3h.01M14.5 8.3h.01M7 11.8h6" /></svg>;
export const Grid = () => <svg {...solid}><path d="M3 3h6v6H3zM11 3h6v6h-6zM3 11h6v6H3zM11 11h6v6h-6z" /></svg>;
export const Expand = () => <svg {...stroke}><path d="M12 3h5v5M8 17H3v-5M17 3l-5.6 5.6M3 17l5.6-5.6" /></svg>;
export const Close = () => <svg {...stroke}><path d="m5 5 10 10M15 5 5 15" /></svg>;
export const Flag = () => <svg {...solid}><path d="M3 2h2v16H3zM6 3h3v3H6zM12 3h3v3h-3zM9 6h3v3H9zM15 6h3v3h-3zM6 9h3v3H6zM12 9h3v3h-3z" /></svg>;

/** A circuit's outline from circuits.json, in a 200 by 200 box. `draw` traces it as it appears. */
export function Outline({ circuit, label, draw = false }) {
  return (
    <svg className={`outline${draw ? ' draw' : ''}`} viewBox="-8 -8 216 216" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={circuit.d} pathLength={draw ? 1 : undefined} />
    </svg>
  );
}
