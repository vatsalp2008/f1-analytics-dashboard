/** The five red lights over the grid. `lit` is how many are on; once they're `out`, they fade away. */
export default function StartLights({ lit, out = false }) {
  return (
    <div className="lights" role="img" aria-label={out ? 'Lights out' : 'The start lights'} data-out={out || undefined}>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} data-lit={n <= lit || undefined} />)}
    </div>
  );
}
