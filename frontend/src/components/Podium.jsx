import { driverImage } from '../utils/data-source';
import { ordinal } from '../utils/format';
import Name from './Name';

/**
 * Three steps to stand on. `places` are driver codes from first to third, null where nobody is; `names` and `colors`
 * are by code. The `tone` says whose podium it is: 'mine', 'model' or 'race'.
 * With `onPress` the steps are buttons: `armed` is the one the next driver goes to, and `maybe` a driver
 * being considered for it, who shows as a shadow.
 */
export default function Podium({ label, places, names, colors = {}, tone, armed = null, maybe = null, onPress }) {
  return (
    <ol className="rostrum" data-tone={tone} aria-label={label}>
      {places.map((code, i) => {
        const shown = code ?? (armed === i ? maybe : null);
        const step = (
          <>
            <span className="figure" key={shown ?? 'nobody'} data-shadow={(shown && !code) || undefined} data-nobody={!shown || undefined}>
              {shown && <img src={driverImage(shown)} alt="" draggable={false} />}
            </span>
            <span className="block"><b className="wide">{i + 1}</b><span className="named">{code && <Name code={code} names={names} />}</span></span>
          </>
        );
        return (
          <li key={i} data-place={i + 1} data-armed={armed === i || undefined} style={{ '--c': colors[code] }}>
            {onPress ? (
              <button type="button" data-drop={i} data-driver={code ?? undefined} aria-label={`${ordinal(i + 1)}: ${code ? `${names[code]}. Take them off` : 'nobody yet'}`} onClick={() => onPress(i)}>{step}</button>
            ) : step}
          </li>
        );
      })}
    </ol>
  );
}
