import { useLayoutEffect, useRef, useState } from 'react';
import { carImage } from '../utils/data-source';
import { themeVars } from '../teams';
import { fitWord, PHONE, stageLayout, stageVars, STRETCHES } from './stage-layout';

const windowSize = () => ({ vw: document.documentElement.clientWidth, vh: window.innerHeight, phone: window.innerWidth <= PHONE });

/** Follow the window's size, in pixels. */
function useWindowSize() {
  const [size, setSize] = useState(windowSize);
  useLayoutEffect(() => {
    const measure = () => setSize(windowSize());
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);
  return size;
}

/** How wide a name is at each stretch of the typeface, once that has loaded. */
function useWordWidths(name) {
  const ruler = useRef(null);
  const [widths, setWidths] = useState({});
  useLayoutEffect(() => {
    let live = true;
    const measure = () => {
      if (!live || !ruler.current) return;
      const ems = [...ruler.current.children].map((el) => el.getBoundingClientRect().width / 100);
      setWidths((known) => ({ ...known, [name]: ems }));
    };
    document.fonts.load('900 100px Archivo', name).then(measure, measure);
    return () => { live = false; };
  }, [name]);
  return [widths[name], ruler];
}

/**
 * The team's garage: lit wall, giant lettering, polished floor and the car.
 * Fixed behind the page, and the same element from choosing a driver to the
 * dashboard, so the car drives from one place to the next.
 *
 * `cars` are the driver codes whose cars may be shown and `car` the one that is.
 * `name` is what the wall says, if not the team. Children stand between the wall and the car.
 */
export default function Stage({ ref, team, name = team.name, view, cars = [], car, number, season, waking = false, children }) {
  const { vw, vh, phone } = useWindowSize();
  const [ems, ruler] = useWordWidths(name);
  const layout = stageLayout(view, vw, vh, phone);
  const word = fitWord(ems ?? STRETCHES.map(() => 1), name.length, layout.word.width, layout.word.caps);
  const vars = { ...themeVars(team), ...stageVars(layout, word, vw) };

  // The rest of the page lines up with the floor too, and a podium's size comes from here.
  useLayoutEffect(() => {
    const page = document.documentElement.style;
    page.setProperty('--floor', `${layout.floor}px`);
    if (layout.stand) page.setProperty('--stand', `${layout.stand}px`);
  }, [layout.floor, layout.stand]);

  return (
    <div className={`stage${waking ? ' waking' : ''}`} ref={ref} style={vars} data-view={view}>
      <div className="seams" />
      <div className="pool" />
      <div className="tubes">{[-2, -1, 0, 1, 2].map((n, k) => <i key={n} style={{ '--n': n, '--k': k }} />)}</div>
      <div className="word" aria-hidden="true" style={{ visibility: ems ? undefined : 'hidden' }}>{name}</div>
      <div className="word-ruler" ref={ruler} aria-hidden="true">
        {STRETCHES.map((stretch) => <span key={stretch} style={{ fontStretch: `${stretch}%` }}>{name}</span>)}
      </div>
      <div className="floor" />
      {children}
      {cars.length > 0 && <div className="car">
        <div className="shadow" />
        {cars.map((code) => (
          <div key={code} className="paint" hidden={code !== car}>
            <img className="mirror" src={carImage(code)} alt="" />
            <img className="real" src={carImage(code)} alt={`${team.name}’s ${season} car${number ? `, number ${number}` : ''}`} />
            <div className="gleam" style={{ maskImage: `url(${carImage(code)})`, WebkitMaskImage: `url(${carImage(code)})` }} />
          </div>
        ))}
      </div>}
      <div className="dark" />
    </div>
  );
}
