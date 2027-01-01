import { driverImage } from '../utils/data-source';

/** A driver as a card to press: their face on their team's colour, `corner` at the top, and their letters with a `note` along the bottom. Put it in a list with the class "cards". */
export default function FaceCard({ code, color, corner, note, ...button }) {
  return (
    <button type="button" data-code={code} style={{ '--c': color }} {...button}>
      <img src={driverImage(code, true)} alt="" draggable={false} />
      <b className="place">{corner}</b>
      <span><b>{code}</b><small>{note}</small></span>
    </button>
  );
}
