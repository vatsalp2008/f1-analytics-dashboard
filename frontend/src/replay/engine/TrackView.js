/**
 * Draws a ReplayModel as a 3D circuit. Knows nothing about the page around it.
 *
 *   const view = new TrackView(container, model, { accent: '#ff2b1c', favourite: 'LEC' });
 *   view.render(t, dt);            // race time in seconds, real seconds since the last frame
 *   view.setMode('follow');        // 'track', 'follow' or 'free'; dragging also switches to a free look, and calls onFree
 *   view.follow(3);                // the car to follow; null for the favourite's, or else the leader's
 *   view.carAt(x, y);              // the car drawn at a point, or null
 *
 * FlatView has the same methods, for browsers without 3D.
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  bendsOf, carGeometry, chequeredTexture, curtain, glowMaterial, groundMaterial, kerbMaterial, kerbs, LABEL_SHAPE, labelTexture, ribbon, roadTexture, sidesOf, spotTexture,
} from './geometry';
import { Sideways } from './sideways';

const SCALE = 0.1; // world units per metre
const RISE = 2; // hills drawn at twice their real height
const LIFT = 8; // lowest point of the track above the ground
const DETAIL = 3; // points drawn per stored point of the track
const WIDTH = 3; // of the track, in world units: wider than life, so it reads from above
const PIT_WIDTH = 0.9;
const TRAIL = 18; // pieces in a car's light trail
const TRAIL_STEP = 0.16; // seconds between them
const SWAY = 0.16; // how far the overview swings to either side, radians
const TILTS = [0.6, 0.68, 0.76, 0.84, 0.92, 1]; // heights to look from, radians above the horizon: low shows the hills, high the shape
const FAR_FOV = 36; // the overview's field of view, degrees
const NEAR_FOV = 54; // and when following a car
const FLAG_COLORS = { SC: '#ffd400', VSC: '#ffd400', RED: '#ff2336' };
const PARKED_COLOR = '#63666d';
const ASIDE = 13; // metres from the middle of the road, where a retired car is parked
const TOUCH = 24; // pixels: how near a car a click counts as on it
const SWIPE = 8; // pixels a finger moves before it's turning the picture
const NO_PAD = { left: 0, right: 0, top: 0, bottom: 0 };
const UP = new THREE.Vector3(0, 1, 0);
const WHITE = new THREE.Color('#ffffff');

export default class TrackView {
  /** `pad`: pixels on each side kept clear of the track, for the page's own lists. `explore`: the wheel and two fingers zoom. */
  constructor(container, model, { accent = '#ffffff', favourite = null, reduced = false, labels = 'leaders', pad = NO_PAD, explore = false, font = 'Archivo, sans-serif' } = {}) {
    Object.assign(this, { container, model, reduced, font, pad });
    this.showLabels = labels; // 'leaders', 'mine' or false
    this.mode = 'track';
    this.free = false;
    this.subject = null;
    this.clock = 0;
    this.tags = []; // the labels drawn last, in pixels
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    container.appendChild(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(FAR_FOV, 1, 0.3, 1500);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x20242e, 1.5));
    const sun = new THREE.DirectionalLight(0xffffff, 2.4);
    sun.position.set(-60, 120, 40);
    this.scene.add(sun);

    this.buildTrack();
    this.buildCars();
    this.setFavourite(favourite);
    this.setAccent(accent);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    Object.assign(this.controls, { enableDamping: true, enablePan: explore, enableZoom: explore, zoomToCursor: explore, minPolarAngle: 0.25, maxPolarAngle: 1.42 });
    this.renderer.domElement.style.touchAction = ''; // the controls take every gesture: leave it to the page to say which ones it needs
    this.noticeTurning(this.renderer.domElement);
    this.renderer.domElement.addEventListener('webglcontextlost', () => setTimeout(() => { if (!this.gone && this.renderer.getContext().isContextLost()) this.onLost?.(); }, 1500));

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(container);
    this.resize();
    this.snapToOverview();
  }

  /** Turning or zooming the picture is a free look. A click isn't, and nor is a swipe up or down where that scrolls the page. */
  noticeTurning(canvas) {
    const fingers = new Map(); // where each went down
    let turning = false;
    canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch') fingers.set(e.pointerId, [e.clientX, e.clientY]); }, true);
    canvas.addEventListener('pointermove', (e) => {
      const from = fingers.get(e.pointerId);
      if (!from || turning) return;
      const [sideways, upright] = [Math.abs(e.clientX - from[0]), Math.abs(e.clientY - from[1])];
      turning = fingers.size > 1 || sideways > SWIPE || (upright > SWIPE && getComputedStyle(canvas).touchAction === 'none');
    }, true);
    for (const end of ['pointerup', 'pointercancel']) canvas.addEventListener(end, (e) => fingers.delete(e.pointerId), true);
    this.controls.addEventListener('start', () => { turning = fingers.size === 0; }); // the mouse means it from the first pixel
    this.controls.addEventListener('end', () => { turning = false; });
    this.controls.addEventListener('change', () => {
      if (!turning || this.free) return;
      this.free = true;
      this.onFree?.();
    });
  }

  /** Race metres to world units. */
  world(x, y, z, out = new THREE.Vector3()) {
    return out.set((x - this.cx) * SCALE, (z - this.lowest) * SCALE * RISE + LIFT, -(y - this.cy) * SCALE);
  }

  buildTrack() {
    const { x, y, z, pitLane } = this.model.track;
    this.cx = (Math.min(...x) + Math.max(...x)) / 2;
    this.cy = (Math.min(...y) + Math.max(...y)) / 2;
    this.lowest = Math.min(...z);
    const stored = x.map((_, i) => this.world(x[i], y[i], z[i]));
    const points = new THREE.CatmullRomCurve3(stored, true, 'centripetal').getPoints(stored.length * DETAIL).slice(0, -1);
    const sides = sidesOf(points, true);
    const { bend, room } = bendsOf(points);
    this.points = points;
    const half = WIDTH / 2;

    this.edge = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
    this.glow = glowMaterial('float d = 1.0 - abs(vUv.x * 2.0 - 1.0); gl_FragColor = vec4(color, d * d * .55 * strength);');
    this.veil = glowMaterial('gl_FragColor = vec4(color, pow(vFade, 1.5) * .5 * strength);');
    this.kerb = kerbMaterial();
    const surface = roadTexture();
    surface.repeat.set(1, Math.round(points.length / 9));
    const road = new THREE.MeshStandardMaterial({ map: surface, roughness: 0.95, side: THREE.DoubleSide });
    const group = new THREE.Group();
    const add = (geometry, material) => group.add(new THREE.Mesh(geometry, material));
    add(curtain(points), this.veil);
    add(ribbon(points, sides, -WIDTH * 2, WIDTH * 2, { raise: -0.12, room }), this.glow);
    add(ribbon(points, sides, -half, half), road);
    add(ribbon(points, sides, -half - 0.17, -half, { raise: 0.03 }), this.edge);
    add(ribbon(points, sides, half, half + 0.17, { raise: 0.03 }), this.edge);
    add(kerbs(points, sides, bend, half), this.kerb);

    // The pit lane, just below the track so that the track covers it where they join
    const lane = pitLane.x.map((_, i) => this.world(pitLane.x[i], pitLane.y[i], pitLane.z[i]));
    const laneSides = sidesOf(lane, false);
    this.laneEdge = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.4 });
    add(ribbon(lane, laneSides, -PIT_WIDTH / 2, PIT_WIDTH / 2, { raise: -0.05, loop: false }), new THREE.MeshStandardMaterial({ color: 0x23272e, roughness: 0.95, side: THREE.DoubleSide }));
    for (const side of [-1, 1]) add(ribbon(lane, laneSides, (side * PIT_WIDTH) / 2 - 0.03, (side * PIT_WIDTH) / 2 + 0.03, { raise: -0.04, loop: false }), this.laneEdge);

    const line = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, 0.9), new THREE.MeshBasicMaterial({ map: chequeredTexture() }));
    line.rotation.x = -Math.PI / 2;
    const finish = new THREE.Group();
    finish.add(line);
    finish.position.copy(points[0]).y += 0.05;
    finish.rotation.y = Math.atan2(-sides[0].z, sides[0].x);
    group.add(finish);

    const reach = Math.max(...points.map((p) => Math.hypot(p.x, p.z))) * 1.9;
    this.ground = groundMaterial(reach);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(reach, 64), this.ground);
    ground.rotation.x = -Math.PI / 2;
    group.add(ground);
    this.scene.add(group);

    // Look across the circuit's long side
    let [xx, zz, xz] = [0, 0, 0];
    for (const p of points) { xx += p.x * p.x; zz += p.z * p.z; xz += p.x * p.z; }
    this.azimuth = -0.5 * Math.atan2(2 * xz, xx - zz);
  }

  buildCars() {
    const { cars, story } = this.model;
    const geometry = carGeometry().scale(SCALE, SCALE, SCALE);
    const spot = spotTexture();
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.cars = cars.map((c, i) => {
      const group = new THREE.Group();
      const color = new THREE.Color(c.color);
      const body = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, color, roughness: 0.36, metalness: 0.15, emissive: color, emissiveIntensity: 0.25 }));
      const halo = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: spot, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.9 }));
      halo.position.y = 0.04;
      group.add(body, halo);
      const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: labelTexture(c.code, c.color, false, this.font), sizeAttenuation: false, depthTest: false, transparent: true }));
      label.center.set(0.5, -0.55);
      label.visible = false;
      this.scene.add(group, label);
      return { i, group, body, halo, label, now: {}, heading: new THREE.Vector3(1, 0, 0), slip: new THREE.Vector3(), lift: 0 };
    });
    this.sideways = new Sideways(cars.length, story.grid, this.model.track.length);

    // Light trails: one strip per car
    const n = cars.length * (TRAIL + 1) * 2;
    this.trail = new THREE.BufferGeometry();
    this.trail.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const colors = new Float32Array(n * 3);
    const fade = new Float32Array(n);
    const index = [];
    cars.forEach((c, i) => {
      const color = new THREE.Color(c.color);
      for (let k = 0; k <= TRAIL; k += 1) {
        const v = (i * (TRAIL + 1) + k) * 2;
        colors.set([color.r, color.g, color.b, color.r, color.g, color.b], v * 3);
        fade.fill((1 - k / TRAIL) ** 1.6, v, v + 2);
        if (k < TRAIL) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
      }
    });
    this.trail.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    this.trail.setAttribute('fade', new THREE.BufferAttribute(fade, 1));
    this.trail.setIndex(index);
    this.trails = new THREE.ShaderMaterial({
      uniforms: { strength: { value: 0.8 } },
      vertexShader: 'attribute vec3 color; attribute float fade; varying vec4 vC; void main() { vC = vec4(color, fade); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float strength; varying vec4 vC; void main() { gl_FragColor = vec4(vC.rgb * 1.25, vC.a * strength); }',
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    const trails = new THREE.Mesh(this.trail, this.trails);
    trails.frustumCulled = false;
    this.scene.add(trails);

    // The chosen driver's beam of light
    const beam = new THREE.CylinderGeometry(0.5, 0.5, 1, 20, 1, true).translate(0, 0.5, 0);
    const height = beam.attributes.position;
    beam.setAttribute('fade', new THREE.BufferAttribute(Float32Array.from({ length: height.count }, (_, i) => 1 - height.getY(i)), 1));
    this.beam = new THREE.Mesh(beam, glowMaterial('gl_FragColor = vec4(color, vFade * vFade * .5 * strength);'));
    this.beam.visible = false;
    this.scene.add(this.beam);
  }

  setAccent(accent) {
    this.accent = new THREE.Color(accent);
    for (const m of [this.ground, this.kerb, this.beam.material]) m.uniforms.color.value.copy(this.accent);
    this.tint = null;
    this.paint(1);
  }

  /** The track's edges glow in the team's colour, or a flag's; close up they're white lines. `part` is how far to go towards it. */
  paint(part, near = false) {
    const goal = this.caution ? new THREE.Color(FLAG_COLORS[this.caution]) : this.accent;
    this.tint = (this.tint ?? goal.clone()).lerp(goal, part);
    for (const m of [this.glow, this.veil]) m.uniforms.color.value.copy(this.tint);
    const white = near && !this.caution ? 0.94 : 0.35;
    this.white = (this.white ?? white) + (white - (this.white ?? white)) * part;
    this.edge.color.copy(this.tint).lerp(WHITE, this.white);
    this.laneEdge.color.copy(this.edge.color);
  }

  setFavourite(code) {
    const before = this.favourite;
    this.favourite = this.model.index[code] ?? null;
    for (const i of new Set([before, this.favourite])) {
      if (i == null) continue;
      const { map } = this.cars[i].label.material;
      const c = this.model.cars[i];
      this.cars[i].label.material.map = labelTexture(c.code, c.color, i === this.favourite, this.font);
      map.dispose();
    }
  }

  follow(car) {
    if (car === this.subject) return;
    this.subject = car;
    this.blend = 0; // fly over to it
    this.named = null;
  }

  /** The car the camera follows: the one asked for, or the favourite's, or the leader's when that isn't in this race. */
  target(t) {
    return this.cars[this.subject ?? this.favourite ?? this.model.orderAt(t)[0]];
  }

  /** The car whose label or body is at this point of the picture, or null. */
  carAt(x, y) {
    const tag = this.tags.find((l) => Math.abs(l.x - x) < l.w && Math.abs(l.y - y) < l.h);
    if (tag) return tag.i;
    const v = new THREE.Vector3();
    let [nearest, away] = [null, TOUCH];
    for (const { i, group } of this.cars) {
      if (!group.visible) continue;
      v.copy(group.position).project(this.camera);
      const d = Math.hypot(((v.x + 1) * this.width) / 2 - x, ((1 - v.y) * this.height) / 2 - y);
      if (v.z < 1 && d < away) [nearest, away] = [i, d];
    }
    return nearest;
  }

  resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const { left, right, top, bottom } = this.pad;
    this.camera.setViewOffset(w, h, (right - left) / 2, (bottom - top) / 2, w, h); // centred in the part that's clear
    this.camera.updateProjectionMatrix();
    this.width = w;
    this.height = h;
    this.labelSize = Math.min(24, Math.max(17, h * 0.05));
    this.fitOverview();
    this.onResize?.();
  }

  /** Look from as high up as shows the circuit's shape without having to go further away. */
  fitOverview() {
    const views = TILTS.map((tilt) => [tilt, this.fitDistance(tilt)]);
    const nearest = Math.min(...views.map(([, distance]) => distance));
    [this.tilt, this.distance] = views.findLast(([, distance]) => distance < nearest * 1.03);
  }

  /** How far back the overview camera must be for the whole track to fit, wherever it sways to. */
  fitDistance(tilt) {
    const probe = this.camera.clone();
    probe.fov = FAR_FOV;
    probe.updateProjectionMatrix();
    const v = new THREE.Vector3();
    const { left, right, top, bottom } = this.pad;
    const [x0, x1] = [(left * 2) / this.width - 0.95, 0.95 - (right * 2) / this.width];
    const [y0, y1] = [(bottom * 2) / this.height - 1, 1 - (top * 2) / this.height];
    const fits = (distance) => (this.reduced ? [0] : [-SWAY, 0, SWAY]).every((sway) => {
      this.overviewPosition(distance, this.azimuth + sway, tilt, probe.position);
      probe.lookAt(0, LIFT, 0);
      probe.updateMatrixWorld(true);
      return this.points.every((p) => {
        v.copy(p).project(probe);
        return v.x > x0 && v.x < x1 && v.y > y0 && v.y < y1;
      });
    });
    let lo = 20;
    let hi = 900;
    for (let step = 0; step < 14; step += 1) {
      const d = (lo + hi) / 2;
      if (fits(d)) hi = d;
      else lo = d;
    }
    return hi;
  }

  overviewPosition(distance, azimuth, tilt, out = new THREE.Vector3()) {
    return out.set(Math.sin(azimuth) * Math.cos(tilt), Math.sin(tilt), Math.cos(azimuth) * Math.cos(tilt)).multiplyScalar(distance);
  }

  snapToOverview() {
    this.overviewPosition(this.distance, this.azimuth, this.tilt, this.camera.position);
    this.controls.target.set(0, LIFT, 0);
    this.camera.lookAt(this.controls.target);
    this.look = this.controls.target.clone();
  }

  setPad(pad) {
    this.pad = pad;
    this.resize();
  }

  setMode(mode) {
    this.free = mode === 'free';
    if (this.free) return; // look around from here
    this.mode = mode;
    this.blend = 0; // ease the camera across to its new job
  }

  /** Draw fewer pixels, for a slower device. False if there are none to spare. */
  coarser() {
    const now = this.renderer.getPixelRatio();
    if (now <= 1) return false;
    this.renderer.setPixelRatio(Math.max(1, now * 0.7));
    this.resize();
    return true;
  }

  render(t, dt = 0.016) {
    const { model } = this;
    this.clock += dt;
    this.caution = model.cautionAt(t);
    const near = this.mode === 'follow' && model.seen(this.target(t).i, t);
    const scale = Math.min(11, Math.max(near ? 1.9 : 2, this.camera.position.distanceTo(this.controls.target) / 21));
    this.size = this.size ? this.size + (scale - this.size) * Math.min(1, dt * 3) : scale;
    const jumped = this.last === undefined || Math.abs(t - this.last) > 2;
    this.last = t;
    this.moveCars(t, dt, near, jumped);
    const light = near ? 0.32 : 1; // close up, the glow would drown the cars
    for (const m of [this.glow, this.veil]) m.uniforms.strength.value += (light - m.uniforms.strength.value) * Math.min(1, dt * 3);
    this.trails.uniforms.strength.value = near ? 0.3 : 0.8;
    this.paint(jumped ? 1 : Math.min(1, dt * 4), near);
    this.updateLabels(t, near, model);
    this.updateBeam(near);
    this.updateCamera(t, dt, near, jumped);
    this.renderer.render(this.scene, this.camera);
  }

  moveCars(t, dt, near, jumped) {
    const { model } = this;
    const trail = this.trail.attributes.position.array;
    const p = new THREE.Vector3();
    const was = new THREE.Vector3();
    const probe = {};
    const places = this.cars.map((car) => {
      const { pits } = car.now;
      if (!model.seen(car.i, t)) return null;
      model.place(car.i, t, car.now);
      car.changed = pits !== undefined && pits !== car.now.pits && !jumped;
      return car.now;
    });
    const offset = this.sideways.update(t, places.map((place, i) => (model.running(i, t) ? place : null)));

    for (const car of this.cars) {
      const { i, group, now } = car;
      const base = i * (TRAIL + 1) * 6;
      group.visible = Boolean(places[i]);
      const parked = !model.running(i, t);
      if (group.visible && car.parked !== parked) {
        car.parked = parked;
        car.body.material.color.set(parked ? PARKED_COLOR : model.cars[i].color);
        car.body.material.emissive.copy(car.body.material.color);
        car.halo.visible = !parked;
      }
      if (!group.visible || parked) trail.fill(0, base, base + (TRAIL + 1) * 6);
      if (!group.visible) continue;
      const { out } = model.cars[i];
      const aside = out === null || now.pits ? 0 : Math.min(1, Math.max(0, 1 + (t - out) / 4)); // off the road over its last few seconds
      const across = (near ? offset[i] : 0) * (1 - aside) + ASIDE * (Math.sign(offset[i]) || 1) * aside; // from far away the cars are drawn too big for room between them to help
      was.copy(group.position);
      this.world(now.x - now.dy * across, now.y + now.dx * across, now.z, group.position);
      group.position.y += 0.05;
      // The pit lane starts a metre or two from where cars leave the track: slide across instead of hopping
      if (car.changed) car.slip.subVectors(was, group.position).clampLength(0, 1.2);
      car.slip.multiplyScalar(jumped ? 0 : Math.exp(-dt * 5));
      group.position.add(car.slip);
      p.set(now.dx, 0, -now.dy);
      car.heading.lerp(p, jumped ? 1 : Math.min(1, dt * 12 + 0.1)).normalize();
      group.rotation.y = Math.atan2(-car.heading.z, car.heading.x);
      group.scale.setScalar(this.size * (i === this.favourite ? 1.18 : 1));
      car.halo.scale.setScalar(near ? 1.1 : 1.2);
      const beside = near ? 0 : this.cars.filter((o) => o !== car && o.group.visible && o.group.position.distanceToSquared(group.position) < this.size ** 2).length;
      car.halo.material.opacity = near ? 0.16 : 0.85 / (1 + beside * 0.7); // lights that overlap add up: on the grid they'd turn white
      car.body.material.emissiveIntensity = near ? 0.03 : 0.3;

      if (parked) continue;
      // The trail walks back from the car along the way it came
      const w = this.size * (near ? 0.04 : 0.085);
      for (let k = 0; k <= TRAIL; k += 1) {
        model.place(i, t - k * TRAIL_STEP * (near ? 0.6 : 1.5), probe);
        this.world(probe.x - probe.dy * across, probe.y + probe.dx * across, probe.z, p);
        const half = w * (1 - (k / TRAIL) * 0.8);
        trail.set([p.x + probe.dy * half, p.y + 0.09, p.z + probe.dx * half, p.x - probe.dy * half, p.y + 0.09, p.z - probe.dx * half], base + k * 6);
      }
    }
    this.trail.attributes.position.needsUpdate = true;
  }

  updateLabels(t, near, model) {
    if (!this.showLabels) return;
    if (!this.named || this.clock - this.namedAt > 0.25) {
      this.namedAt = this.clock;
      this.named = new Set(near || this.showLabels === 'mine' ? [] : model.orderAt(t).slice(0, 3));
      for (const mine of [this.favourite, this.subject]) if (mine !== null) this.named.add(mine);
      if (near) {
        const me = this.target(t).group.position;
        for (const c of this.cars) if (c.group.position.distanceTo(me) < 16) this.named.add(c.i);
      }
    }
    const unit = 2 / (this.height * this.camera.projectionMatrix.elements[5]);
    const shown = [];
    const v = new THREE.Vector3();
    for (const c of this.cars) {
      const on = this.named.has(c.i) && c.group.visible;
      c.label.visible = on;
      if (!on) continue;
      c.label.position.copy(c.group.position);
      c.label.position.y += this.size * 0.12;
      const px = this.labelSize * (c.i === this.favourite ? 1.2 : 1);
      c.label.scale.set(px * unit * LABEL_SHAPE, px * unit, 1);
      c.label.renderOrder = c.i === this.favourite ? 11 : 10;
      v.copy(c.label.position).project(this.camera);
      shown.push({ c, px, x: (v.x * this.camera.aspect * this.height) / 2, y: (v.y * this.height) / 2 });
    }
    // Where cars run nose to tail the labels stack upwards; the chosen driver's keeps the lowest spot
    shown.sort((a, b) => (b.c.i === this.favourite) - (a.c.i === this.favourite) || a.y - b.y);
    const taken = [];
    for (const l of shown) {
      let lift = 6;
      const w = l.px * 1.35;
      for (let guard = 0; guard < 8; guard += 1) {
        const hit = taken.find((o) => Math.abs(o.x - l.x) < w + o.w && Math.abs(o.y - (l.y + lift)) < (o.px + l.px) / 2 + 2);
        if (!hit) break;
        lift = hit.y - l.y + (hit.px + l.px) / 2 + 3;
      }
      taken.push({ x: l.x, y: l.y + lift, w, px: l.px });
      l.c.lift += (-lift / l.px - l.c.lift) * 0.2;
      l.c.label.center.set(0.5, l.c.lift);
    }
    this.tags = taken.map(({ x, y, w, px }, k) => ({ i: shown[k].c.i, x: this.width / 2 + x, y: this.height / 2 - y - px / 2, w, h: px / 2 + 2 }));
  }

  updateBeam(near) {
    const car = this.cars[this.favourite];
    this.beam.visible = Boolean(car?.group.visible) && !near;
    if (!this.beam.visible) return;
    this.beam.position.copy(car.group.position);
    this.beam.scale.set(this.size * 0.16, this.distance * 0.11, this.size * 0.16);
    this.beam.material.uniforms.strength.value = this.reduced ? 1 : 0.85 + Math.sin(this.clock * 3) * 0.15;
  }

  updateCamera(t, dt, near, jumped) {
    const car = near ? this.target(t) : null;
    const fov = near ? NEAR_FOV : FAR_FOV;
    if (Math.abs(this.camera.fov - fov) > 0.05) {
      this.camera.fov += (fov - this.camera.fov) * Math.min(1, dt * 3.5);
      this.camera.updateProjectionMatrix();
    }
    if (this.free) {
      this.ride(car, dt, jumped);
      this.controls.update();
      return;
    }
    this.riding = null;
    this.blend = Math.min(1, (this.blend ?? 1) + dt / 1.4);
    const goal = new THREE.Vector3();
    const look = new THREE.Vector3();
    if (car) {
      this.chase = (this.chase ?? car.heading.clone()).lerp(car.heading, Math.min(1, dt * 1.8)).normalize();
      goal.copy(car.group.position).addScaledVector(this.chase, -3.1).addScaledVector(UP, 1.12);
      look.copy(car.group.position).addScaledVector(this.chase, 5).addScaledVector(UP, 0.2);
    } else {
      const sway = this.reduced ? 0 : Math.sin(this.clock * 0.13) * SWAY;
      this.overviewPosition(this.distance, this.azimuth + sway, this.tilt, goal);
      look.set(0, LIFT, 0);
      this.chase = null;
    }
    let ease = this.blend < 1 ? Math.min(1, dt * (1.2 + this.blend * 6)) : Math.min(1, dt * (near ? 7 : 5));
    if (jumped && near && this.blend === 1) ease = 1; // already following: go straight to the new place
    this.camera.position.lerp(goal, ease);
    this.look.lerp(look, ease);
    this.camera.lookAt(this.look);
    this.controls.target.copy(this.look);
  }

  /** Looking around a followed car: the camera travels with it, and comes to circle the car itself. */
  ride(car, dt, jumped) {
    this.controls.enablePan = this.controls.enableZoom && !car;
    this.controls.zoomToCursor = this.controls.enablePan;
    this.controls.minDistance = car ? 1.6 : 12;
    this.controls.maxDistance = car ? 70 : this.distance * 1.5;
    if (!car) { this.riding = null; return; }
    const { position } = car.group;
    if (this.riding?.car === car) {
      const moved = position.clone().sub(this.riding.at);
      this.camera.position.add(moved);
      this.controls.target.add(moved).lerp(position, jumped ? 1 : Math.min(1, dt * 3));
    }
    this.riding = { car, at: position.clone() };
  }

  dispose() {
    this.gone = true;
    this.observer.disconnect();
    this.controls.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      o.material?.map?.dispose();
      o.material?.dispose();
    });
    this.renderer.dispose();
    this.renderer.forceContextLoss(); // browsers only allow a few 3D pictures at a time
    this.renderer.domElement.remove();
  }
}
