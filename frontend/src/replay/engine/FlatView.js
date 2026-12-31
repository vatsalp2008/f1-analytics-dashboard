import { placeLabels } from './labels';

/**
 * Draws a ReplayModel as a flat map: the same methods as TrackView, for browsers
 * without 3D and devices too slow for it.
 */
export default class FlatView {
  constructor(container, model, { accent = '#ffffff', favourite = null, labels = 'leaders', inset = 0, font = 'Archivo, sans-serif' } = {}) {
    Object.assign(this, { container, model, accent, inset, font });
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
  setMode(mode) { this.mode = mode; }
  setInset(inset) { this.inset = inset; this.resize(); }

  resize() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(1, this.container.clientWidth);
    this.height = Math.max(1, this.container.clientHeight);
    this.canvas.width = this.width * ratio;
    this.canvas.height = this.height * ratio;
    this.ratio = ratio;
    const { left, right, low, high } = this.box;
    const edge = Math.min(62, this.height * 0.15); // clear of the buttons above and below
    this.fit = Math.min((this.width - this.inset - 64) / (right - left), (this.height - edge * 2) / (high - low));
  }

  line({ x, y }, loop) {
    const { ctx } = this;
    ctx.beginPath();
    x.forEach((_, i) => { const [a, b] = this.turn(x[i], y[i]); ctx[i ? 'lineTo' : 'moveTo'](a, -b); });
    if (loop) ctx.closePath();
  }

  render(t, dt = 0.016) {
    const { ctx, model, ratio } = this;
    const { left, right, low, high } = this.box;
    const target = model.cars[this.favourite] && model.running(this.favourite, t) ? this.favourite : model.orderAt(t)[0];
    const follow = this.mode === 'follow';
    this.zoom += ((follow ? 5 : 1) - this.zoom) * Math.min(1, dt * 4);
    const near = (this.zoom - 1) / 4;
    const at = model.place(target, t);
    const [fx, fy] = this.turn(at.x, at.y);
    const scale = this.fit * this.zoom;
    const midX = ((left + right) / 2) * (1 - near) + fx * near;
    const midY = ((low + high) / 2) * (1 - near) + fy * near;
    const toX = (a) => (this.width + this.inset) / 2 + (a - midX) * scale;
    const toY = (b) => this.height / 2 - (b - midY) * scale;

    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.save();
    ctx.translate((this.width + this.inset) / 2 - midX * scale, this.height / 2 + midY * scale);
    ctx.scale(scale, scale);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    this.line(model.track.pitLane, false);
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.lineWidth = 2 / scale;
    ctx.stroke();
    this.line(model.track, true);
    for (const [color, width] of [[this.accent, 13], ['#16191f', 9]]) {
      ctx.strokeStyle = color;
      ctx.lineWidth = (width * (1 + near)) / scale;
      ctx.stroke();
    }
    ctx.restore();

    // The chosen driver matters most, then the leaders
    const order = model.orderAt(t).filter((i) => model.running(i, t));
    if (order.includes(this.favourite)) order.unshift(...order.splice(order.indexOf(this.favourite), 1));
    ctx.font = `700 13px ${this.font}`;
    ctx.textBaseline = 'middle';
    const cars = order.map((i) => {
      const p = model.place(i, t);
      const [a, b] = this.turn(p.x, p.y);
      const mine = i === this.favourite;
      return {
        i, mine, code: model.cars[i].code, x: toX(a), y: toY(b), r: (mine ? 7 : 5) * (1 + near * 0.6),
        nx: this.outside * (p.dx * this.sin + p.dy * this.cos), ny: this.outside * (p.dx * this.cos - p.dy * this.sin),
      };
    });
    for (const { i, mine, x, y, r } of [...cars].reverse()) { // the most important last, so on top
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = model.cars[i].color;
      ctx.fill();
      ctx.strokeStyle = mine ? '#fff' : 'rgba(8,9,12,.8)';
      ctx.lineWidth = mine ? 2.5 : 1.5;
      ctx.stroke();
    }
    if (!this.showLabels) return;
    const leaders = follow || this.showLabels === 'mine' ? [] : model.orderAt(t).slice(0, 3);
    const named = cars.filter((c) => c.mine || near > 0.5 || leaders.includes(c.i)).map((c) => ({ ...c, w: ctx.measureText(c.code).width + 12, h: 19 }));
    placeLabels(named).forEach((spot, k) => {
      if (!spot) return;
      const { mine, code, w, h } = named[k];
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
