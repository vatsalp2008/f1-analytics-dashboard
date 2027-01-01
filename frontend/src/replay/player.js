/**
 * The race clock and its controls, with no drawing and no React. A view calls
 * tick() every frame; the page around it subscribes to a snapshot that changes
 * about five times a second, or at once when something is pressed.
 */
const TELL_EVERY = 200; // milliseconds
const ON_THE_GRID = 5; // seconds shown before lights out
const START_PACE = [9, 1.4]; // the first seconds are worth seeing at close to real speed, whatever speed is set
const LAP_BEGUN = 3; // seconds into a lap, after which going back means to the start of this one
export const SPEEDS = [1, 2, 4, 8, 16, 30];

export class RacePlayer {
  /** `t`: where to start. `follow`: start behind a car, by index, or `true` for the visitor's own driver. */
  constructor(model, { speed = 8, playing = true, t = -ON_THE_GRID, follow = null } = {}) {
    Object.assign(this, { model, playing, speed, cruise: speed });
    this.base = 'track'; // what the camera does when nobody is turning it
    this.mode = 'track'; // or 'follow', or 'free'
    this.target = null; // the car to follow, by index: null for the visitor's own driver, or else the leader
    this.flat = null; // a flat map instead of 3D: null until RaceView has decided
    this.listeners = new Set();
    this.toldAt = 0;
    this.t = this.inside(t);
    if (follow !== null) Object.assign(this, { base: 'follow', mode: 'follow', speed: 1, target: follow === true ? null : follow });
    this.take();
  }

  get start() { return -ON_THE_GRID; }
  get end() { return this.model.end - 1; }
  inside(t) { return Math.min(Math.max(t, this.start), this.end); }

  /** Move on by `dt` real seconds. */
  tick(dt, now) {
    if (this.playing) {
      this.t += dt * (this.t < START_PACE[0] ? Math.min(this.speed, START_PACE[1]) : this.speed);
      if (this.t >= this.end) {
        this.t = this.end;
        this.playing = false;
        this.tell();
        return;
      }
      if (now - this.toldAt > TELL_EVERY) this.tell(now);
    }
  }

  take() {
    const { t, playing, speed, mode, base, target, flat, no3d, model } = this;
    this.snapshot = { t, playing, speed, mode, base, target, flat, no3d, lap: model.leaderLapAt(Math.max(0, t)), caution: model.cautionAt(t) };
  }

  tell(now = performance.now()) {
    this.toldAt = now;
    this.take();
    this.listeners.forEach((listen) => listen());
  }

  set(changes) {
    Object.assign(this, changes);
    this.tell();
  }

  play() { this.set(this.t >= this.end ? { t: this.start, playing: true } : { playing: true }); }
  pause() { this.set({ playing: false }); }
  toggle() { if (this.playing) this.pause(); else this.play(); }
  seek(t) { this.set({ t: this.inside(t) }); }
  skip(seconds) { this.seek(this.t + seconds); }

  /** To the start of a lap: 1 for the next one, -1 for this one, or the one before if it has only just begun. */
  skipLap(by) {
    const { model, t } = this;
    const lap = model.leaderLapAt(Math.max(0, t));
    const to = by > 0 ? lap + 1 : t - model.lapStart(lap) > LAP_BEGUN ? lap : lap - 1;
    this.seek(to < 1 ? this.start : to > model.totalLaps ? this.end : model.lapStart(to));
  }

  setSpeed(speed) { this.set({ speed }); }
  /** One speed up or down. */
  changeSpeed(by) { this.set({ speed: (by > 0 ? SPEEDS.find((s) => s > this.speed) : SPEEDS.findLast((s) => s < this.speed)) ?? this.speed }); }

  /** Following a car is only comfortable at real speed, so that comes with it. Looking around changes nothing else. */
  setMode(mode) {
    if (mode === 'free' || mode === this.base) { this.set({ mode }); return; }
    if (mode === 'follow') this.set({ mode, base: mode, cruise: this.speed, speed: 1 });
    else this.set({ mode, base: mode, speed: this.cruise });
  }

  /** Put the camera behind a car, by index; null for the visitor's own driver, or else the leader. */
  follow(target) {
    this.target = target;
    this.setMode('follow');
  }

  /** Choose between the flat map and 3D, and stay with it even on a slow device. */
  setFlat(flat) { this.set({ flat, insisted: true }); }

  subscribe = (listen) => {
    this.listeners.add(listen);
    return () => this.listeners.delete(listen);
  };

  getSnapshot = () => this.snapshot;
}
