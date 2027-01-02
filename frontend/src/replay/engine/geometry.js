/** Shapes and surfaces for the 3D track. Everything here is generic: the driving game can build from the same parts. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const fadeVertex = `
  attribute float fade; varying float vFade; varying vec2 vUv;
  void main() { vFade = fade; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** Light rather than paint: adds to whatever is behind it. */
export function glowMaterial(fragment, color = '#fff') {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, strength: { value: 1 } },
    vertexShader: fadeVertex,
    fragmentShader: `uniform vec3 color; uniform float strength; varying float vFade; varying vec2 vUv; void main() { ${fragment} }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
  });
}

export function kerbMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color('#fff') } }, vertexShader: fadeVertex, side: THREE.DoubleSide,
    fragmentShader: 'uniform vec3 color; varying float vFade; void main() { gl_FragColor = vec4(mix(color, vec3(.95), vFade), 1.0); }',
  });
}

/** A faint grid that fades out towards `reach`, so the height of the track above it can be seen. */
export function groundMaterial(reach) {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color('#fff') }, reach: { value: reach } },
    vertexShader: 'varying vec3 vP; void main() { vP = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
    fragmentShader: `uniform vec3 color; uniform float reach; varying vec3 vP;
      float lines(vec2 p, float size) { vec2 g = abs(fract(p / size - .5) - .5) / fwidth(p / size); return 1.0 - min(min(g.x, g.y), 1.0); }
      void main() { float r = length(vP.xz) / reach; float fade = pow(max(0.0, 1.0 - r), 1.6);
        gl_FragColor = vec4(color, (lines(vP.xz, 10.0) * .16 + lines(vP.xz, 50.0) * .2 + .05) * fade); }`,
    transparent: true, depthWrite: false,
  });
}

/** Unit vectors pointing across the road at each point, level with the ground. `loop` joins the last point to the first. */
export function sidesOf(points, loop) {
  const n = points.length;
  const k = (i) => (loop ? (i + n) % n : Math.min(Math.max(i, 0), n - 1));
  return points.map((_, i) => {
    const a = points[k(i - 1)];
    const b = points[k(i + 1)];
    const along = new THREE.Vector3(b.x - a.x, 0, b.z - a.z).normalize();
    return new THREE.Vector3(along.z, 0, -along.x);
  });
}

/** How sharply the road turns at each point (signed, per world unit), and how far a strip may reach before it folds over inside the corner. */
export function bendsOf(points) {
  const n = points.length;
  const raw = points.map((p, i) => {
    const a = points[(i - 4 + n) % n];
    const b = points[(i + 4) % n];
    const [ax, az, bx, bz] = [p.x - a.x, p.z - a.z, b.x - p.x, b.z - p.z];
    const [la, lb] = [Math.hypot(ax, az), Math.hypot(bx, bz)];
    return (ax * bz - az * bx) / Math.max(1e-6, la * lb * (la + lb) * 0.5);
  });
  const bend = raw.map((_, i) => {
    let sum = 0;
    for (let k = -5; k <= 5; k += 1) sum += raw[(i + k + n) % n];
    return sum / 11;
  });
  const room = bend.map((c) => {
    const radius = 0.82 / Math.max(1e-4, Math.abs(c));
    return { left: c > 0 ? 99 : radius, right: c > 0 ? radius : 99 };
  });
  return { bend, room };
}

function build({ position, uv, fade, index }) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('fade', new THREE.BufferAttribute(fade, 1));
  if (index) g.setIndex(index);
  return g;
}

/** A strip `from` to `to` sideways from a line of points, `raise` above it. */
export function ribbon(points, sides, from, to, { raise = 0, room = null, loop = true } = {}) {
  const n = points.length;
  const rows = loop ? n + 1 : n;
  const position = new Float32Array(rows * 6);
  const uv = new Float32Array(rows * 4);
  const index = [];
  for (let k = 0; k < rows; k += 1) {
    const p = points[k % n];
    const s = sides[k % n];
    const a = room ? Math.max(from, -room[k % n].left) : from;
    const b = room ? Math.min(to, room[k % n].right) : to;
    position.set([p.x + s.x * a, p.y + raise, p.z + s.z * a, p.x + s.x * b, p.y + raise, p.z + s.z * b], k * 6);
    uv.set([0, k / n, 1, k / n], k * 4);
    if (k < rows - 1) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  const g = build({ position, uv, fade: new Float32Array(rows * 2).fill(1), index });
  g.computeVertexNormals();
  return g;
}

/** A curtain of light from the track down to the ground, which makes the hills visible. */
export function curtain(points) {
  const n = points.length;
  const position = new Float32Array((n + 1) * 6);
  const fade = new Float32Array((n + 1) * 2);
  const index = [];
  for (let k = 0; k <= n; k += 1) {
    const p = points[k % n];
    position.set([p.x, p.y, p.z, p.x, 0, p.z], k * 6);
    fade.set([1, 0], k * 2);
    if (k < n) index.push(k * 2, k * 2 + 1, k * 2 + 2, k * 2 + 1, k * 2 + 3, k * 2 + 2);
  }
  return build({ position, uv: new Float32Array((n + 1) * 4), fade, index });
}

/** Striped kerbs wherever the track bends. */
export function kerbs(points, sides, bend, half) {
  const n = points.length;
  const position = [];
  const fade = [];
  for (let k = 0; k < n; k += 1) {
    if (Math.abs(bend[k]) < 0.075) continue;
    const j = (k + 1) % n;
    for (const side of [-1, 1]) {
      const a = side * half;
      const b = side * (half + 0.17);
      for (const [i, w] of [[k, a], [k, b], [j, a], [k, b], [j, b], [j, a]]) {
        position.push(points[i].x + sides[i].x * w, points[i].y + 0.045, points[i].z + sides[i].z * w);
        fade.push(k % 2);
      }
    }
  }
  return build({ position: new Float32Array(position), uv: new Float32Array(fade.length * 2), fade: new Float32Array(fade) });
}

/** Tarmac: fine grain with a darker, rubbered-in racing line. */
export function roadTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 128, 0);
  for (const [at, shade] of [[0, '#2b3038'], [0.3, '#20242b'], [0.5, '#15181d'], [0.7, '#20242b'], [1, '#2b3038']]) g.addColorStop(at, shade);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 9000; i += 1) {
    ctx.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'},${0.012 + Math.random() * 0.03})`;
    ctx.fillRect(Math.random() * 128, Math.random() * 256, 1, 1 + Math.random() * 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function chequeredTexture() {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext('2d');
  for (let i = 0; i < 16; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      ctx.fillStyle = (i + j) % 2 ? '#fff' : '#111';
      ctx.fillRect(i * 4, j * 4, 4, 4);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}

export function spotTexture() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export const LABEL_SHAPE = 232 / 92;

/** A driver's code on a tag with their team's colour. `mine` turns it white. */
export function labelTexture(code, color, mine, font) {
  const c = document.createElement('canvas');
  c.width = 232;
  c.height = 92;
  const ctx = c.getContext('2d');
  ctx.beginPath();
  ctx.roundRect(4, 4, 224, 84, 16);
  ctx.fillStyle = mine ? '#ffffff' : 'rgba(8,9,12,.82)';
  ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(18, 20, 14, 52, 7);
  ctx.fill();
  ctx.fillStyle = mine ? '#0a0a0c' : '#ffffff';
  ctx.font = `700 54px ${font}`;
  ctx.textBaseline = 'middle';
  ctx.fillText(code, 48, 49);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A simple open-wheel car in metres, nose along +X. White parts take the team colour, dark ones stay dark. */
export function carGeometry() {
  const parts = [];
  const add = (geometry, shade, x, y, z, reshape) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    reshape?.(g.attributes.position);
    g.translate(x, y, z);
    g.computeVertexNormals();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(shade), 3));
    g.deleteAttribute('uv');
    parts.push(g);
  };
  const box = (l, h, w) => new THREE.BoxGeometry(l, h, w);
  const taper = (front, back) => (p) => {
    for (let i = 0; i < p.count; i += 1) {
      const [h, w] = p.getX(i) > 0 ? front : back;
      p.setY(i, p.getY(i) * h);
      p.setZ(i, p.getZ(i) * w);
    }
  };
  add(box(2.55, 0.32, 0.6), 1, 1.38, 0.42, 0, taper([0.4, 0.36], [1.25, 1.1])); // nose
  add(box(1.55, 0.5, 1.55), 1, -0.45, 0.44, 0, taper([0.95, 0.96], [0.72, 0.5])); // sidepods
  add(box(2.1, 0.62, 0.34), 1, -1.0, 0.86, 0, taper([1.05, 1.15], [0.28, 0.3])); // engine cover
  add(box(0.16, 0.2, 0.3), 0.1, 0.12, 1.12, 0); // air intake
  add(box(0.7, 0.24, 0.52), 0.08, 0.42, 0.74, 0); // cockpit
  add(new THREE.SphereGeometry(0.15, 12, 8), 2.4, 0.36, 0.86, 0); // helmet
  add(new THREE.TorusGeometry(0.33, 0.04, 6, 18, Math.PI).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2), 0.1, 0.42, 1.0, 0); // halo
  add(box(0.5, 0.06, 1.98), 1, 2.5, 0.2, 0); // front wing
  add(box(0.3, 0.05, 1.9), 0.12, 2.32, 0.3, 0);
  for (const z of [0.98, -0.98]) add(box(0.56, 0.24, 0.05), 1, 2.46, 0.28, z);
  add(box(0.46, 0.06, 1.18), 1, -2.42, 1.04, 0); // rear wing
  add(box(0.3, 0.05, 1.14), 0.12, -2.5, 0.88, 0);
  for (const z of [0.58, -0.58]) add(box(0.62, 0.7, 0.05), 1, -2.4, 0.74, z);
  add(box(4.1, 0.06, 1.36), 0.08, -0.25, 0.13, 0); // floor
  for (const [x, z, r] of [[1.58, 0.82, 0.35], [1.58, -0.82, 0.35], [-1.75, 0.8, 0.37], [-1.75, -0.8, 0.37]]) {
    add(new THREE.CylinderGeometry(r, r, 0.36, 18).rotateX(Math.PI / 2), 0.045, x, r, z);
    add(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 0.38, 14).rotateX(Math.PI / 2), 0.3, x, r, z);
  }
  return mergeGeometries(parts);
}
