/**
 * Room to race. A replay knows how far along the road every car is, not how far
 * across it, so cars side by side would drive through each other. This moves
 * them apart: two abreast on the grid, and to one side to pass.
 */
const LENGTH = 11; // cars closer than this along the road need room, metres
const WIDTH = 4.6; // and this much of it, side by side
const GRID = 3.4; // grid slots are this far from the middle of the road
const PACE = 7; // how fast a car moves across, metres a second

export class Sideways {
  /** `grid` lists car indexes from pole; `length` is the lap in metres. */
  constructor(cars, grid, length) {
    this.offset = new Float32Array(cars);
    this.slot = new Float32Array(cars);
    grid.forEach((car, i) => { this.slot[car] = i % 2 ? -GRID : GRID; });
    this.length = length;
    this.t = null;
  }

  /**
   * Update for time `t`, given what ReplayModel.place() says about each car (null
   * for cars that have gone). Offsets are metres to the left of the road's middle.
   */
  update(t, places) {
    const { offset, slot, length } = this;
    const elapsed = this.t === null ? Infinity : Math.abs(t - this.t);
    this.t = t;
    const grid = Math.min(1, Math.max(0, 1 - (t - 2) / 6)); // out of the slots over the first few seconds
    const push = new Float32Array(offset.length);
    for (let i = 0; i < places.length; i += 1) {
      for (let j = i + 1; j < places.length; j += 1) {
        const [a, b] = [places[i], places[j]];
        if (!a || !b || a.pits !== b.pits) continue;
        let gap = (a.driven - b.driven) % 1;
        gap = Math.abs(gap - Math.round(gap)) * length;
        if (gap > LENGTH) continue;
        const wanted = WIDTH * (1 - (gap / LENGTH) ** 2);
        const apart = offset[i] - offset[j];
        const side = Math.sign(apart) || Math.sign(slot[i] - slot[j]) || 1;
        const short = wanted - Math.abs(apart);
        if (short > 0) {
          push[i] += (side * short) / 2;
          push[j] -= (side * short) / 2;
        }
      }
    }
    const most = elapsed > 2 ? Infinity : PACE * Math.max(elapsed, 0.004); // after a jump in time, start afresh
    for (let i = 0; i < offset.length; i += 1) {
      if (!places[i]) continue;
      const goal = push[i] ? offset[i] + push[i] : slot[i] * grid;
      const limit = places[i].pits ? 1.2 : 9;
      const step = Math.min(Math.max(goal - offset[i], -most), most);
      offset[i] = Math.min(Math.max(offset[i] + step, -limit), limit);
    }
    return offset;
  }
}
