/** A driver's name, or their three letters where there's no room for it: the style sheet decides which. */
export default function Name({ code, names }) {
  return <><span className="full">{names[code]}</span><span className="code" aria-hidden="true">{code}</span></>;
}
