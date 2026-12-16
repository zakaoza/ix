// Turns a picture into an icon. It all happens in the browser: the picture is never sent anywhere.
import { COLORS, SIZE } from './self.js';

const LARGEST = 1024; // Big photos are made smaller first, so the sliders stay quick.
const FINE = 8; // Every square of the icon is the average of 8x8 samples.
const CLOSEST = 6; // How far the zoom goes

const canvasOf = (width, height) => {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true });
  context.imageSmoothingQuality = 'high';
  return { canvas, context };
};

/** Opens a picture file. It throws when the browser cannot read it. */
export async function loadPicture(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, LARGEST / Math.max(bitmap.width, bitmap.height));
  const { canvas, context } = canvasOf(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas;
}

/** The zoom (0 to 1) at which the picture just fills the square. At 0 all of it can be seen. */
export function fillingZoom({ width, height }) {
  const widest = Math.max(width, height) / Math.min(width, height);
  return Math.log(widest) / Math.log(widest * CLOSEST);
}

/** The chosen part of the picture as size x size pixels of red, green, blue and alpha. All of `view` is 0 to 1. */
export function sample(picture, size, { zoom, x, y }) {
  const side = size * FINE;
  const { width, height } = picture;
  const widest = Math.max(width, height) / Math.min(width, height);
  const scale = (side / Math.max(width, height)) * (widest * CLOSEST) ** zoom;
  const { context } = canvasOf(side, side);
  context.imageSmoothingEnabled = scale < 1; // Small pixel art has to stay sharp.
  context.drawImage(picture, (side - width * scale) * x, (side - height * scale) * y, width * scale, height * scale);
  const fine = context.getImageData(0, 0, side, side).data;
  const out = new Uint8ClampedArray(size * size * 4);
  for (let i = 0; i < size * size; i += 1) {
    const sum = [0, 0, 0, 0];
    for (let b = 0; b < FINE; b += 1) {
      for (let a = 0; a < FINE; a += 1) {
        const at = ((Math.floor(i / size) * FINE + b) * side + (i % size) * FINE + a) * 4;
        for (let c = 0; c < 3; c += 1) sum[c] += fine[at + c] * fine[at + 3];
        sum[3] += fine[at + 3];
      }
    }
    for (let c = 0; c < 3; c += 1) out[i * 4 + c] = sum[3] ? sum[c] / sum[3] : 0;
    out[i * 4 + 3] = sum[3] / FINE ** 2;
  }
  return out;
}

/** A colour as numbers whose distance is close to the difference people see (Oklab). */
function seen(color) {
  const [r, g, b] = color.map((n) => (n <= 10 ? n / 3295 : ((n / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122 * r + 0.5363 * g + 0.0815 * b);
  const m = Math.cbrt(0.2119 * r + 0.6807 * g + 0.1074 * b);
  const s = Math.cbrt(0.0883 * r + 0.2817 * g + 0.63 * b);
  return [0.2105 * l + 0.7936 * m - 0.0041 * s, 1.978 * l - 2.4286 * m + 0.4506 * s, 0.0259 * l + 0.7828 * m - 0.8087 * s];
}
const apart = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
const mean = (list) => [0, 1, 2].map((c) => list.reduce((sum, item) => sum + item[c], 0) / list.length);
const hex = (color) => `#${color.map((n) => Math.round(n).toString(16).padStart(2, '0')).join('')}`;

/**
 * Chooses the 15 colours that suit the picture best and gives every pixel the nearest one.
 * See-through pixels stay empty. A simple picture needs fewer colours, and then `spare` fills up the palette.
 */
export function pixelate(data, size, spare) {
  const dots = [];
  for (let i = 0; i < size * size; i += 1) {
    if (data[i * 4 + 3] < 128) continue;
    const color = [...data.subarray(i * 4, i * 4 + 3)];
    dots.push({ i, color, seen: seen(color) });
  }
  // Start with colours that are far apart, so small things such as eyes get their own, and then settle.
  let centers = [];
  if (dots.length) {
    const middle = mean(dots.map((dot) => dot.seen));
    const far = dots.map((dot) => ({ dot, gap: Infinity }));
    let next = dots.reduce((a, b) => (apart(b.seen, middle) < apart(a.seen, middle) ? b : a));
    while (next && centers.length < COLORS) {
      centers.push(next.seen);
      for (const one of far) one.gap = Math.min(one.gap, apart(one.dot.seen, centers.at(-1)));
      const best = far.reduce((a, b) => (b.gap > a.gap ? b : a));
      next = best.gap > 1e-9 ? best.dot : null;
    }
  }
  let groups = [];
  for (let round = 0; round < 12; round += 1) {
    groups = centers.map(() => []);
    for (const dot of dots) {
      let best = 0;
      for (let c = 1; c < centers.length; c += 1) if (apart(dot.seen, centers[c]) < apart(dot.seen, centers[best])) best = c;
      groups[best].push(dot);
    }
    groups = groups.filter((group) => group.length);
    centers = groups.map((group) => mean(group.map((dot) => dot.seen)));
  }
  // From dark to light, so the palette is easy to find your way in.
  const order = groups.map((group, c) => ({ group, light: centers[c][0] })).sort((a, b) => a.light - b.light);
  const colors = order.map(({ group }) => hex(mean(group.map((dot) => dot.color))));
  for (const color of spare) if (colors.length < COLORS && !colors.includes(color)) colors.push(color);
  while (colors.length < COLORS) colors.push('#ffffff');

  const pixels = new Uint8Array(SIZE * SIZE);
  const block = SIZE / size;
  order.forEach(({ group }, c) => {
    for (const { i } of group) {
      for (let b = 0; b < block; b += 1) {
        for (let a = 0; a < block; a += 1) pixels[(Math.floor(i / size) * block + b) * SIZE + (i % size) * block + a] = c + 1;
      }
    }
  });
  return { colors, pixels };
}
