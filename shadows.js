// The figure to trace in the painter, and the 16x16 size.
import { SIZE } from './self.js';

const [SKIN, EYE, CLOTHES] = [2, 6, 7]; // Their places in the palette
/* A plain bald half body, as big as the ready-made angels. Every line is [first row, last row, which pixels],
   counted from the middle: "0-3" is four to each side. */
const FIGURE = {
  32: [
    [SKIN, [[7, 7, '0-3'], [8, 8, '0-4'], [9, 17, '0-5'], [13, 14, '6-6'], [18, 18, '0-4'], [19, 19, '0-3'], [20, 20, '0-2'], [21, 24, '0-1']]],
    [CLOTHES, [[22, 22, '2-4'], [23, 23, '2-6'], [24, 24, '1-7'], [25, 25, '0-7'], [26, 31, '0-8']]],
    [EYE, [[14, 15, '2-3']]],
  ],
  16: [
    [SKIN, [[3, 3, '0-1'], [4, 8, '0-2'], [9, 9, '0-1'], [10, 11, '0-0']]],
    [CLOTHES, [[11, 11, '1-2'], [12, 12, '0-3'], [13, 15, '0-4']]],
    [EYE, [[7, 7, '1-1']]],
  ],
};
/** How dark each part is, so the head and the body can be told apart. */
export const DARKNESS = { [SKIN]: 0.2, [CLOTHES]: 0.32, [EYE]: 0.5 };

/** Makes every block of 2x2 one colour: the one it had most of. When it is a draw, the
 * first in the palette wins (outlines come first), so both sides of a face stay the same. */
export function halve(pixels) {
  const out = new Uint8Array(SIZE * SIZE);
  for (let y = 0; y < SIZE; y += 2) {
    for (let x = 0; x < SIZE; x += 2) {
      const at = [0, 1, SIZE, SIZE + 1].map((step) => y * SIZE + x + step);
      const found = at.map((i) => pixels[i]);
      const often = (p) => found.filter((other) => other === p).length;
      const [best] = found.sort((a, b) => often(b) - often(a) || (a || 99) - (b || 99));
      for (const i of at) out[i] = best;
    }
  }
  return out;
}
/** 16 when an icon was painted in 16x16, otherwise 32. */
export const sizeOf = (pixels) => (pixels.some(Boolean) && halve(pixels).every((p, i) => p === pixels[i]) ? 16 : 32);

/** The figure as pixels, in the colours of the palette. */
export function shadow(size) {
  const pixels = new Uint8Array(SIZE * SIZE);
  const middle = size / 2;
  const block = SIZE / size;
  const put = (x, y, color) => {
    for (let b = 0; b < block; b += 1) for (let a = 0; a < block; a += 1) pixels[(y * block + b) * SIZE + x * block + a] = color;
  };
  for (const [color, rows] of FIGURE[size]) {
    for (const [top, bottom, spans] of rows) {
      for (const [from, to] of spans.split(' ').map((span) => span.split('-').map(Number))) {
        for (let y = top; y <= bottom; y += 1) {
          for (let i = from; i <= to; i += 1) {
            put(middle - 1 - i, y, color);
            put(middle + i, y, color);
          }
        }
      }
    }
  }
  return pixels;
}
