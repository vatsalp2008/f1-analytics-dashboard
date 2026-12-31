/**
 * The race clock and its controls, with no drawing and no React. A view calls
 * tick() every frame; the page around it subscribes to a snapshot that changes
 * about five times a second, or at once when something is pressed.
 */
const TELL_EVERY = 200; // milliseconds
const ON_THE_GRID = 5; // seconds shown before lights out
const START_PACE = [9, 1.4]; // the first seconds are worth seeing at close to real speed, whatever speed is set

export class RacePlayer {
  constructor(model, { speed = 8, playing = true } = {}) {
    this.model = model;
    this.t = -ON_THE_GRID;
    this.speed = speed;
    this.playing = playing;
    this.mode = 'track'; // or 'follow'
    this.listeners = new Set();
    this.toldAt = 0;
    this.take();
  }

  get start() { return -ON_THE_GRID; }
  get end() { return this.model.end - 1; }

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
    const { t, playing, speed, mode, model } = this;
    this.snapshot = { t, playing, speed, mode, lap: model.leaderLapAt(Math.max(0, t)), caution: model.cautionAt(t) };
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
  seek(t) { this.set({ t: Math.min(Math.max(t, this.start), this.end) }); }
  setSpeed(speed) { this.set({ speed }); }
  /** Following a car is only comfortable at real speed, so that comes with it. */
  setMode(mode) { this.set(mode === 'follow' ? { mode, speed: 1 } : { mode, speed: this.speed === 1 ? 8 : this.speed }); }

  subscribe = (listen) => {
    this.listeners.add(listen);
    return () => this.listeners.delete(listen);
  };

  getSnapshot = () => this.snapshot;
}
