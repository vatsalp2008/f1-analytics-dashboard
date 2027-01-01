/** Small icons, drawn in the text colour. */
const stroke = { viewBox: '0 0 20 20', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true };
const solid = { viewBox: '0 0 20 20', fill: 'currentColor', 'aria-hidden': true };

export const ArrowRight = () => <svg {...stroke}><path d="M3 10h13M11 4.5 16.5 10 11 15.5" /></svg>;
export const ChevronDown = () => <svg {...stroke}><path d="m5 7.5 5 5 5-5" /></svg>;
export const Play = () => <svg {...solid}><path d="M5 2.8v14.4a.8.8 0 0 0 1.2.7l11.6-7.2a.8.8 0 0 0 0-1.4L6.2 2.1A.8.8 0 0 0 5 2.8Z" /></svg>;
export const Pause = () => <svg {...solid}><path d="M4 3.2c0-.7.5-1.2 1.2-1.2h1.6C7.5 2 8 2.5 8 3.2v13.6c0 .7-.5 1.2-1.2 1.2H5.2C4.5 18 4 17.5 4 16.8ZM12 3.2c0-.7.5-1.2 1.2-1.2h1.6c.7 0 1.2.5 1.2 1.2v13.6c0 .7-.5 1.2-1.2 1.2h-1.6c-.7 0-1.2-.5-1.2-1.2Z" /></svg>;

/** A circuit's outline from circuits.json, in a 200 by 200 box. `draw` traces it as it appears. */
export function Outline({ circuit, label, draw = false }) {
  return (
    <svg className={`outline${draw ? ' draw' : ''}`} viewBox="-8 -8 216 216" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <path d={circuit.d} pathLength={draw ? 1 : undefined} />
    </svg>
  );
}
