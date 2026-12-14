// Run with node render-icon.js. Geometry is in percentages of the icon width.
// Each outline returns the signed distance to its edge (negative inside).
import sharp from "sharp";
import { Buffer } from "node:buffer";

const size = 1536;
const radius = 32.2;
const width = 15.4;
const gap = 2.1;
const colors = [
  [39, 222, 164],
  [255, 108, 59],
  [28, 144, 255],
  [255, 245, 228],
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const length = (x, y) => Math.sqrt(x * x + y * y);
const dots = [161, 135, 109].map((a) => [
  radius * Math.cos((a * Math.PI) / 180),
  radius * Math.sin((a * Math.PI) / 180),
]);
function segment(x, y, corner, extraGap) {
  // Offset a smaller annular quadrant outwards to round all four corners equally.
  const r = length(x, y);
  // Widen horizontal cuts to leave room for the visible side wall.
  const offset = gap / 2 + corner + (y < x ? extraGap : 0);
  if (y < x) [x, y] = [y, x];
  const inner = radius - width / 2 + corner;
  const outer = radius + width / 2 - corner;
  const near = Math.sqrt(inner * inner - offset * offset);
  const far = Math.sqrt(outer * outer - offset * offset);
  if (x < offset || (r > outer && x * outer < offset * r))
    return length(x - offset, y - clamp(y, near, far)) - corner;
  return Math.max(inner - r, r - outer, offset - x) - corner;
}
function play(px, py) {
  // Equilateral triangle with a rounded offset, optically centered.
  let x = Math.abs(py) - 10.5;
  let y = px + 7.3;
  if (x + Math.sqrt(3) * y > 0) [x, y] = [(x - Math.sqrt(3) * y) / 2, (-Math.sqrt(3) * x - y) / 2];
  x -= clamp(x, -21, 0);
  return -length(x, y) * Math.sign(y) - 3.7;
}
function render() {
  const corner = 2.8;
  const bevel = 1.45;
  const depth = 1.85;
  const tilt = 0.17;
  const parts = [
    [0, (x, y) => segment(-x, -y, corner, depth * 0.43)],
    [1, (x, y) => segment(x, -y, corner, depth * 0.43)],
    [2, (x, y) => segment(x, y, corner, depth * 0.43)],
    ...dots.map(([cx, cy], i) => [i, (x, y) => length(x - cx, y - cy) - 5.55]),
    [3, play],
  ];
  const rgb = Buffer.alloc(size * size * 3);
  const foreground = Buffer.alloc(size * size * 4);
  const background = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++) {
    const x = (((i % size) + 0.5) * 100) / size - 50;
    const y = ((Math.floor(i / size) + 0.5) * 100) / size - 50 + depth / 2;
    const glow = Math.exp(-((x + 10) ** 2 + (y + 38) ** 2) / 1900);
    let r = 4 + 10 * glow,
      g = 6 + 16 * glow,
      b = 15 + 29 * glow;
    background[i * 3] = r;
    background[i * 3 + 1] = g;
    background[i * 3 + 2] = b;
    let shadow = 0;
    for (const [id, dist] of parts) {
      const d = dist(x, y);
      if (d > 16) continue;
      // Offset the same outline for the lower face, including the three dots.
      const bottom = dist(x - depth * tilt, y - depth);
      if (d > 0 && bottom > 0) {
        const s = Math.max(0, dist(x - 1, y - depth - 1.5));
        shadow = Math.max(shadow, 0.82 * Math.exp((-s * s) / 22));
        continue;
      }
      const side = d > 0;
      const dx = side ? x - depth * tilt : x,
        dy = side ? y - depth : y;
      // The distance gradient gives the outward normal for the bevel lighting.
      const nx = (dist(dx + 0.01, dy) - dist(dx - 0.01, dy)) * 50;
      const ny = (dist(dx, dy + 0.01) - dist(dx, dy - 0.01)) * 50;
      const light = -0.5 * nx - 0.866 * ny;
      const bev = id === 3 ? bevel * 0.72 : bevel;
      const edge = clamp(1 + d / bev, 0, 1);
      let shade = 1 - 0.0015 * x - 0.002 * y;
      let white = Math.max(0, (-x - y + 15) * 0.0015);
      if (side) {
        shade = 0.59 + 0.15 * light + 0.08 * nx * nx;
        white = 0;
      } else if (edge > 0) {
        const slope = clamp(edge * 7, 0, 1);
        shade *= 1 + slope * (Math.min(0, light) * 0.21 - 0.03);
        white += slope * (0.045 + 0.26 * Math.max(0, light)) + 0.14 * Math.max(0, 1 - edge * 6);
      }
      const color = colors[id];
      const channel = (c) => clamp(c * shade * (1 - white) + 255 * white, 0, 255);
      r = channel(color[0]);
      g = channel(color[1]);
      b = channel(color[2]);
      foreground[i * 4] = r;
      foreground[i * 4 + 1] = g;
      foreground[i * 4 + 2] = b;
      foreground[i * 4 + 3] = 255;
      break;
    }
    if (foreground[i * 4 + 3]) shadow = 0;
    else foreground[i * 4 + 3] = 255 * shadow;
    rgb[i * 3] = r * (1 - shadow);
    rgb[i * 3 + 1] = g * (1 - shadow);
    rgb[i * 3 + 2] = b * (1 - shadow);
  }
  return { rgb, foreground, background };
}

const { rgb, foreground, background } = render();
const icon = sharp(rgb, { raw: { width: size, height: size, channels: 3 } });
for (const pixels of [16, 32, 192, 512]) {
  await icon.clone().resize(pixels).png().toFile(`public/icon-v3-${pixels}.png`);
}

// Android shows the central 72 dp of a 108 dp layer. Export at 4x density.
const resources = "android/app/src/main/res/drawable-xxxhdpi";
for (const [name, layer, channels] of [
  ["foreground", foreground, 4],
  ["background", background, 3],
]) {
  await sharp(layer, { raw: { width: size, height: size, channels } })
    .resize(288)
    .extend({ top: 72, left: 72, right: 72, bottom: 72, extendWith: "copy" })
    .png()
    .toFile(`${resources}/timer_${name}.png`);
}
