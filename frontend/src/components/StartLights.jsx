/** The five red lights over the grid. `lit` is how many are on, and with `green` the next one is green; once they're `out`, they fade away. `small` ones have no case. */
export default function StartLights({ lit, green = false, out = false, small = false, label = out ? 'Lights out' : 'The start lights' }) {
  return (
    <span className="lights" role="img" aria-label={label} data-out={out || undefined} data-small={small || undefined}>
      {[1, 2, 3, 4, 5].map((n) => <i key={n} data-lit={n <= lit || undefined} data-green={(green && n === lit + 1) || undefined} />)}
    </span>
  );
}
