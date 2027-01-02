import { useEffect, useRef } from 'react';
import FlatView from '../replay/engine/FlatView';

/** Where everyone is on the circuit, for while the camera is down among the cars. */
export default function MiniMap({ player, driver, target, accent }) {
  const box = useRef(null);
  const view = useRef(null);
  useEffect(() => {
    const map = new FlatView(box.current, player.model, { accent, favourite: driver, labels: false, small: true });
    view.current = map;
    const draw = () => map.render(player.t);
    map.onResize = draw; // a canvas is wiped when its size changes, and a paused race wouldn't draw it again
    draw();
    const stop = player.subscribe(draw); // a few times a second is plenty at this size
    return () => { stop(); map.dispose(); };
  }, [player, driver, accent]);
  useEffect(() => { view.current.follow(target); }, [target, player, driver, accent]);
  return <div className="mini" ref={box} aria-hidden="true" />;
}
