import { placeLabels } from './labels';

const FLAG_COLORS = { SC: '#ffd400', VSC: '#ffd400', RED: '#ff2336' };
const TOUCH = 24; // pixels: how near a car a click counts as on it
const SIDE = 44; // pixels for names at either end of the circuit
const NO_PAD = { left: 0, right: 0, top: 0, bottom: 0 };

/**
 * Draws a ReplayModel as a flat map: the same methods as TrackView, for browsers
 * without 3D, devices too slow for it, and `small` enough for a corner of the page.
 */
export default class FlatView {
  constructor(container, model, { accent = '#ffffff', favourite = null, labels = 'leaders', pad = NO_PAD, small = false, font = 'Archivo, sans-serif' } = {}) {
    Object.assign(this, { container, model, accent, pad, small, font });
    this.showLabels = labels;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%';
    this.ctx = this.canvas.getContext('2d');
    container.appendChild(this.canvas);
    const { x, y } = model.track;
    this.cx = (Math.min(...x) + Math.max(...x)) / 2;
    this.cy = (Math.min(...y) + Math.max(...y)) / 2;
    // Lay the circuit's long side across the picture
    let [xx, yy, xy] = [0, 0, 0];
    x.forEach((_, i) => { const [a, b] = [x[i] - this.cx, y[i] - this.cy]; xx += a * a; yy += b * b; xy += a * b; });
    const angle = -0.5 * Math.atan2(2 * xy, xx - yy);
    this.cos = Math.cos(angle);
    this.sin = Math.sin(angle);
    const flat = x.map((_, i) => this.turn(x[i], y[i]));
    const area = x.reduce((sum, _, i) => { const j = (i + 1) % x.length; return sum + x[i] * y[j] - x[j] * y[i]; }, 0);
    this.outside = area > 0 ? 1 : -1; // which side of the road is the outside: right if it runs anticlockwise
    this.box = { left: Math.min(...flat.map((p) => p[0])), right: Math.max(...flat.map((p) => p[0])), low: Math.min(...flat.map((p) => p[1])), high: Math.max(...flat.map((p) => p[1])) };
    this.zoom = 1;
    this.cars = []; // as drawn last, in pixels
    this.tags = [];
    this.subject = null;
    this.setFavourite(favourite);
    this.setMode('track');
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
  }

  turn(x, y) {
    const [a, b] = [x - this.cx, y - this.cy];
    return [a * this.cos - b * this.sin, a * this.sin + b * this.cos];
  }

  setAccent(accent) { this.accent = accent; }
  setFavourite(code) { this.favourite = this.model.index[code] ?? null; }
  setMode(mode) { if (mode !== 'free') this.mode = mode; }
  setPad(pad) { this.pad = pad; this.resize(); }
  follow(car) { this.subject = car; }

  carAt(x, y) {
    const tag = this.tags.find((l) => Math.abs(l.x - x) < l.w / 2 + 3 && Math.abs(l.y - y) < l.h / 2 + 3);
    if (tag) return tag.i;
    const away = (c) => Math.hypot(c.x - x, c.y - y);
    const nearest = this.cars.reduce((best, c) => (!best || away(c) < away(best) ? c : best), null);
    return nearest && away(nearest) < TOUCH ? nearest.i : null;
  }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.canvas.width = this.width * ratio;
    this.canvas.height = this.height * ratio;
    this.ratio = ratio;
    const { left, right, low, high } = this.box;
    const side = this.small ? 8 : SIDE;
    this.fit = Math.max(1e-6, Math.min((this.width - this.pad.left - this.pad.right - side * 2) / (right - left), (this.height - this.pad.top - this.pad.bottom - (this.small ? 16 : 8)) / (high - low)));
    this.onResize?.();
  }

  line({ x, y }, loop) {
    const { ctx } = this;
    ctx.beginPath();
    x.forEach((_, i) => { const [a, b] = this.turn(x[i], y[i]); ctx[i ? 'lineTo' : 'moveTo'](a, -b); });
    if (loop) ctx.closePath();
  }

  render(t, dt = 0.016) {
    const { ctx, model, ratio, small } = this;
    const { left, right, low, high } = this.box;
    const target = this.subject ?? this.favourite ?? model.orderAt(t)[0];
    const follow = this.mode === 'follow' && model.seen(target, t); // once it has retired, show the whole track again
    this.zoom += ((follow ? 5 : 1) - this.zoom) * Math.min(1, dt * 4);
    const near = (this.zoom - 1) / 4;
    const at = model.place(target, t);
    const [fx, fy] = this.turn(at.x, at.y);
    const scale = this.fit * this.zoom;
    const midX = ((left + right) / 2) * (1 - near) + fx * near;
    const midY = ((low + high) / 2) * (1 - near) + fy * near;
    const [homeX, homeY] = [(this.width + this.pad.left - this.pad.right) / 2, (this.height + this.pad.top - this.pad.bottom) / 2];
    const toX = (a) => homeX + (a - midX) * scale;
    const toY = (b) => homeY - (b - midY) * scale;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.translate(homeX - midX * scale, homeY + midY * scale);
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    if (!small) {
      this.line(model.track.pitLane, false);
      ctx.strokeStyle = 'rgba(255,255,255,.35)';
      ctx.lineWidth = 2 / scale;
      ctx.stroke();
    }
    this.line(model.track, true);
    for (const [color, width] of [[FLAG_COLORS[model.cautionAt(t)] ?? this.accent, small ? 5 : 13], ['#16191f', small ? 2.5 : 9]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = (width * (1 + near)) / scale;
      ctx.stroke();
    }
    ctx.restore();

    // The chosen driver matters most, then the one being followed, then the leaders
    const order = model.orderAt(t).filter((i) => model.seen(i, t));
    for (const first of [this.subject, this.favourite]) if (order.includes(first)) order.unshift(...order.splice(order.indexOf(first), 1));
    ctx.font = `700 13px ${this.font}`;
    ctx.textBaseline = 'middle';
    this.cars = order.map((i) => {
      const p = model.place(i, t);
      const [a, b] = this.turn(p.x, p.y);
      const mine = i === this.favourite;
      const picked = mine || i === this.subject;
      return {
        i, mine, picked, parked: !model.running(i, t), code: model.cars[i].code, x: toX(a), y: toY(b), r: (small ? (picked ? 5 : 3) : picked ? 7 : 5) * (1 + near * 0.6),
        nx: this.outside * (p.dx * this.sin + p.dy * this.cos), ny: this.outside * (p.dx * this.cos - p.dy * this.sin),
      };
    });
    for (const { i, picked, parked, x, y, r } of [...this.cars].reverse()) { // the most important last, so on top
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = parked ? '#63666d' : model.cars[i].color;
      ctx.fill();
      ctx.strokeStyle = picked ? '#fff' : 'rgba(8,9,12,.8)';
      ctx.lineWidth = picked ? 2.5 : small ? 1 : 1.5;
      ctx.stroke();
    }
    this.tags = [];
    if (!this.showLabels) return;
    const leaders = follow || this.showLabels === 'mine' ? [] : model.orderAt(t).slice(0, 3);
    const named = this.cars.filter((c) => c.picked || near > 0.5 || leaders.includes(c.i)).map((c) => ({ ...c, w: ctx.measureText(c.code).width + 12, h: 19 }));
    const { pad, width, height } = this;
    const spots = placeLabels(named, (l) => l.x - l.w / 2 > pad.left && l.x + l.w / 2 < width - pad.right && l.y - l.h / 2 > pad.top && l.y + l.h / 2 < height - pad.bottom);
    ctx.beginPath();
    spots.forEach((spot, k) => { // a line back to the car, from a name that had to move away
      if (!spot?.row) return;
      ctx.moveTo(named[k].x, named[k].y);
      ctx.lineTo(spot.x, spot.y);
    });
    ctx.strokeStyle = 'rgba(255,255,255,.6)';
    ctx.lineWidth = 1;
    ctx.stroke();
    spots.forEach((spot, k) => {
      if (!spot) return;
      const { i, mine, code, w, h } = named[k];
      this.tags.push({ i, ...spot });
      ctx.fillStyle = mine ? '#fff' : 'rgba(8,9,12,.82)';
      ctx.beginPath();
      ctx.roundRect(spot.x - w / 2, spot.y - h / 2, w, h, 5);
      ctx.fill();
      ctx.fillStyle = mine ? '#08090b' : '#fff';
      ctx.fillText(code, spot.x - w / 2 + 6, spot.y + 1);
    });
  }

  dispose() {
    this.observer.disconnect();
    this.canvas.remove();
  }
}
