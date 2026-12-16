// Draws a 32x32 angel out of parts, and the ready-made templates.
import { COLORS, SIZE } from './self.js';

export const PARTS = {
  hair: { label: 'Hair', options: { short: 'Short', long: 'Long', curly: 'Curly', spiky: 'Spiky', bob: 'Bob', buns: 'Two buns', none: 'None' } },
  eyes: { label: 'Eyes', options: { round: 'Round', sparkle: 'Sparkly', sleepy: 'Sleepy', happy: 'Happy', wink: 'Wink', visor: 'Visor' } },
  mouth: { label: 'Mouth', options: { smile: 'Smile', small: 'Small', open: 'Open', smirk: 'Smirk', fang: 'Little fang' } },
  halo: { label: 'Halo', options: { ring: 'Ring', crown: 'Crown', star: 'Star', broken: 'Broken', horns: 'Little horns', none: 'None' } },
  wings: { label: 'Wings', options: { grand: 'Grand', small: 'Small', sharp: 'Sharp', none: 'None' } },
};
export const TINTS = {
  skin: 'Skin', hairColor: 'Hair', eyeColor: 'Eyes', robe: 'Clothes', sash: 'Ribbon', haloColor: 'Halo', wingColor: 'Wings',
};

// The fixed place of every colour in the palette.
const [LINE, SKIN, SKIN2, HAIR, HAIR2, EYE, ROBE, ROBE2, SASH, HALO, WING, WING2, BLUSH, MOUTH, WHITE] = Array.from({ length: COLORS }, (_, i) => i + 1);

function shade(hex, amount) {
  const mix = (at) => Math.round(parseInt(hex.slice(at, at + 2), 16) * (1 - amount) + [70, 80, 130][(at - 1) / 2] * amount);
  return `#${[1, 3, 5].map((at) => mix(at).toString(16).padStart(2, '0')).join('')}`;
}

export function compose(look) {
  const pixels = new Uint8Array(SIZE * SIZE);
  const dot = (x, y, c) => { if (x >= 0 && x < SIZE && y >= 0 && y < SIZE) pixels[y * SIZE + x] = c; };
  const both = (x, y, c) => { dot(x, y, c); dot(31 - x, y, c); };
  /** One centred row: `half` pixels to each side of the middle. */
  const row = (y, half, c) => { for (let i = 0; i < half; i += 1) both(15 - i, y, c); };
  const blob = (cx, cy, r, c) => {
    for (let y = -r; y <= r; y += 1) for (let x = -r; x <= r; x += 1) if (x * x + y * y <= r * r + 1) both(cx + x, cy + y, c);
  };

  // Wings, as rows of [first, last] on the left side. The right side mirrors them.
  const wings = {
    grand: [10, [[2, 3], [1, 4], [0, 5], [0, 6], [0, 7], [1, 8], [1, 8], [1, 8], [2, 9], [2, 9], [3, 9], [3, 9], [4, 9], [5, 9]]],
    small: [17, [[3, 5], [2, 7], [2, 8], [3, 9], [3, 9], [5, 9]]],
    sharp: [9, [[0, 0], [0, 1], [0, 2], [1, 3], [1, 5], [0, 6], [0, 7], [1, 8], [2, 9], [1, 9], [2, 9], [4, 9], [5, 9]]],
  }[look.wings];
  wings?.[1].forEach(([from, to], i) => {
    for (let x = from; x <= to; x += 1) both(x, wings[0] + i, (x + i * 2) % 5 === 0 ? WING2 : WING);
  });

  // Hair that hangs behind the body
  if (look.hair === 'long') for (let y = 10; y <= 26; y += 1) row(y, y > 24 ? 7 : 8, y > 20 ? HAIR2 : HAIR);

  // Clothes and neck
  [5, 7, 8, 8, 9, 9, 9, 9, 9, 9].forEach((half, i) => row(22 + i, half, ROBE));
  for (let y = 26; y <= 31; y += 1) { both(8, y, ROBE2); both(12, y, ROBE2); }
  row(21, 2, SKIN2); row(22, 2, SKIN); row(23, 1, SKIN);
  both(13, 22, SASH); both(13, 23, SASH); both(14, 24, SASH); both(15, 25, SASH); both(15, 26, SASH); both(14, 27, SASH);

  // Head and face
  [4, 5, 6, 6, 6, 6, 6, 6, 6, 5, 4, 2].forEach((half, i) => row(9 + i, half, SKIN));
  row(20, 2, SKIN);
  both(10, 17, BLUSH); both(11, 17, BLUSH);
  const eye = {
    round: () => { both(12, 14, EYE); both(13, 14, EYE); both(12, 15, EYE); both(13, 15, EYE); dot(12, 14, WHITE); dot(18, 14, WHITE); },
    sparkle: () => { for (let y = 13; y <= 16; y += 1) { both(12, y, EYE); both(13, y, EYE); } dot(12, 13, WHITE); dot(18, 13, WHITE); dot(13, 16, WHITE); dot(19, 16, WHITE); },
    sleepy: () => { both(11, 15, LINE); both(12, 15, LINE); both(13, 15, LINE); both(12, 16, EYE); },
    happy: () => { both(11, 15, LINE); both(12, 14, LINE); both(13, 15, LINE); },
    wink: () => { dot(12, 14, WHITE); dot(13, 14, EYE); dot(12, 15, EYE); dot(13, 15, EYE); dot(18, 14, LINE); dot(19, 15, LINE); dot(20, 14, LINE); },
    visor: () => { row(14, 6, EYE); row(15, 6, EYE); dot(11, 14, WHITE); dot(12, 14, WHITE); },
  };
  eye[look.eyes]();
  const mouth = {
    smile: () => { both(14, 17, MOUTH); both(15, 18, MOUTH); },
    small: () => both(15, 18, MOUTH),
    open: () => { row(17, 2, MOUTH); row(18, 1, MOUTH); },
    smirk: () => { dot(15, 18, MOUTH); dot(16, 18, MOUTH); dot(17, 17, MOUTH); },
    fang: () => { row(17, 2, MOUTH); dot(17, 18, WHITE); },
  };
  mouth[look.mouth]();

  // Hair in front
  if (look.hair !== 'none') {
    [4, 6, 7, 7, 7].forEach((half, i) => row(7 + i, half, HAIR));
    both(14, 8, HAIR2); both(13, 8, HAIR2);
    for (const x of [9, 10, 11, 13, 15]) both(x, 12, HAIR);
    dot(16, 12, SKIN); both(9, 13, HAIR); both(9, 14, HAIR);
    if (look.hair === 'bob' || look.hair === 'long') for (let y = 13; y <= 19; y += 1) { both(9, y, HAIR); both(8, y, HAIR2); }
    if (look.hair === 'curly') { blob(9, 10, 2, HAIR); blob(12, 7, 2, HAIR); blob(8, 14, 1, HAIR); both(9, 9, HAIR2); both(12, 6, HAIR2); row(6, 3, HAIR); }
    if (look.hair === 'spiky') for (const [x, y] of [[15, 5], [15, 6], [14, 6], [11, 5], [11, 6], [12, 6], [12, 7], [8, 7], [9, 8], [8, 8], [7, 11], [8, 11], [8, 10]]) both(x, y, HAIR);
    if (look.hair === 'buns') { blob(8, 6, 2, HAIR); both(8, 5, HAIR2); }
  }

  // A dark line around everything drawn so far
  const inside = pixels.slice();
  const filled = (x, y) => x >= 0 && x < SIZE && y >= 0 && y < SIZE && inside[y * SIZE + x] > 0;
  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      if (!filled(x, y) && (filled(x - 1, y) || filled(x + 1, y) || filled(x, y - 1) || filled(x, y + 1))) dot(x, y, LINE);
    }
  }

  // The halo floats on top, without a line
  const halo = {
    ring: () => { for (let x = 12; x <= 15; x += 1) { both(x, 1, HALO); both(x, 4, HALO); } both(10, 2, HALO); both(11, 2, HALO); both(10, 3, HALO); both(11, 3, HALO); },
    crown: () => { for (let x = 11; x <= 15; x += 1) { both(x, 4, HALO); both(x, 3, HALO); } both(11, 1, HALO); both(11, 2, HALO); both(15, 0, HALO); both(15, 1, HALO); both(15, 2, HALO); both(14, 2, HALO); },
    star: () => { both(15, 0, HALO); both(15, 1, HALO); row(2, 4, HALO); row(3, 2, HALO); both(13, 4, HALO); both(14, 4, HALO); },
    broken: () => { for (const x of [12, 13, 14, 17, 18]) dot(x, 1, HALO); for (const x of [13, 14, 15, 18, 19]) dot(x, 4, HALO); dot(10, 2, HALO); dot(11, 2, HALO); dot(10, 3, HALO); dot(11, 3, HALO); dot(21, 3, HALO); dot(22, 1, HALO); },
    horns: () => { both(10, 6, HALO); both(9, 5, HALO); both(9, 4, HALO); both(8, 3, HALO); both(10, 5, HALO); },
    none: () => {},
  };
  halo[look.halo]();

  const { skin, hairColor, robe, wingColor } = look;
  return {
    colors: ['#3a3f4b', skin, shade(skin, 0.18), hairColor, shade(hairColor, 0.22), look.eyeColor, robe, shade(robe, 0.16), look.sash,
      look.haloColor, wingColor, shade(wingColor, 0.2), '#f3a6b0', '#a8434f', '#ffffff'],
    pixels,
  };
}

/** Ready-made selves. Every one is a starting point that people can change completely. */
export const TEMPLATES = [
  {
    look: { hair: 'long', eyes: 'sparkle', mouth: 'small', halo: 'ring', wings: 'grand', skin: '#fbe3d2', hairColor: '#f4f1ea', eyeColor: '#5b7bd0', robe: '#ffffff', sash: '#a9bbe4', haloColor: '#fff3c4', wingColor: '#ffffff' },
    self: { name: 'Luma', title: 'Keeper of quiet mornings', aura: '#c9d9f7', traits: [1, 0, 1, 2], story: 'Luma looks after the first light of every day. She collects lost feathers and gives them back to whoever dropped them.', likes: 'sunrise, tea, very small birds', dislikes: 'slammed doors', voice: 'Soft and short sentences. Notices tiny things.', catchphrase: 'The light is kind today.', opening: 'Oh… hello. I did not hear you land.' },
  },
  {
    look: { hair: 'spiky', eyes: 'round', mouth: 'fang', halo: 'broken', wings: 'sharp', skin: '#e9b48f', hairColor: '#e2644f', eyeColor: '#7a2e2e', robe: '#3f4557', sash: '#e2644f', haloColor: '#ffd166', wingColor: '#e8ecf6' },
    self: { name: 'Riot', title: 'Fell twice, on purpose', aura: '#f6c3b4', traits: [4, 4, 4, 0], story: 'Riot broke his halo trying to skateboard on it. He says it looks better this way.', likes: 'bad ideas, loud music, races', dislikes: 'rules, waiting', voice: 'Fast, excited, lots of energy. Dares people to do harmless silly things.', catchphrase: 'Worth it!', opening: 'YES, finally, somebody fun.' },
  },
  {
    look: { hair: 'curly', eyes: 'sleepy', mouth: 'small', halo: 'ring', wings: 'small', skin: '#c98f6b', hairColor: '#4b3832', eyeColor: '#4b3832', robe: '#cdd7f3', sash: '#8fa3d8', haloColor: '#fdf0b5', wingColor: '#f7f9ff' },
    self: { name: 'Dozer', title: 'Asleep since Tuesday', aura: '#d9d2f2', traits: [1, 1, 0, 1], story: 'Dozer guards a cloud so soft that nobody has ever stolen it. He has never checked.', likes: 'blankets, rain, soup', dislikes: 'alarms', voice: 'Slow and sleepy, with yawns… and pauses.', catchphrase: 'Five more minutes.', opening: 'Mmh… is it important?' },
  },
  {
    look: { hair: 'bob', eyes: 'visor', mouth: 'smirk', halo: 'star', wings: 'sharp', skin: '#f3cdb6', hairColor: '#5cc6c9', eyeColor: '#243a5e', robe: '#e7edf7', sash: '#5cc6c9', haloColor: '#8df0e4', wingColor: '#bfe6f2' },
    self: { name: 'Nova-7', title: 'Angel, version 7.2', aura: '#bdeeea', traits: [3, 3, 3, 3], story: 'Nova-7 was built to deliver miracles on time. She is learning what jokes are, one at a time.', likes: 'statistics, puzzles, neon', dislikes: 'low battery', voice: 'Precise, slightly robotic. Gives made-up percentages for silly things.', catchphrase: 'Miracle delivered.', opening: 'Visitor found. Friendliness: 94 percent.' },
  },
  {
    look: { hair: 'buns', eyes: 'happy', mouth: 'open', halo: 'crown', wings: 'small', skin: '#fbdcc8', hairColor: '#f5a8c0', eyeColor: '#a34a6b', robe: '#fff4f8', sash: '#f28bb0', haloColor: '#ffd9a0', wingColor: '#fff0f5' },
    self: { name: 'Mochi', title: 'Royal snack inspector', aura: '#fbd3e0', traits: [3, 1, 4, 0], story: 'Mochi won her crown in a cake contest where she was the judge.', likes: 'cake, stickers, compliments', dislikes: 'raisins pretending to be chocolate', voice: 'Cheerful and bubbly. Compares everything to food.', catchphrase: 'Ten out of ten, would bite.', opening: 'Hiii! Did you bring snacks?' },
  },
  {
    look: { hair: 'short', eyes: 'round', mouth: 'smile', halo: 'horns', wings: 'grand', skin: '#8d5a41', hairColor: '#2c2a33', eyeColor: '#4a3aa0', robe: '#5b4b8a', sash: '#f0c75e', haloColor: '#f0c75e', wingColor: '#d9d3ef' },
    self: { name: 'Orion', title: 'Teller of tall tales', aura: '#cfc6ee', traits: [3, 3, 2, 2], story: 'Orion claims he once arm-wrestled the moon. The moon has not denied it.', likes: 'stars, riddles, an audience', dislikes: 'spoilers', voice: 'Dramatic storyteller. Turns small events into epic legends.', catchphrase: 'And that is mostly true.', opening: 'Sit down. You look like somebody who needs a legend.' },
  },
];
const CALLED = {
  Luma: 'Yes? | Mm? I am listening.',
  Riot: 'WHAT. | Yeah?',
  Dozer: 'Mmh… yes? | Five more minutes.',
  'Nova-7': 'Yes? | Request received.',
  Mochi: 'Yesss? | Is it snack time?',
  Orion: 'Yes? | You called, and the stars heard.',
};
for (const { self } of TEMPLATES) Object.assign(self, { answers: CALLED[self.name], avoid: '' });

const any = (list) => list[Math.floor(Math.random() * list.length)];
/** Mixes parts and colours that already go well together. */
export function surprise() {
  const tint = any(TEMPLATES).look;
  return {
    ...Object.fromEntries(Object.entries(PARTS).map(([key, { options }]) => [key, any(Object.keys(options).filter((o) => o !== 'none'))])),
    ...Object.fromEntries(Object.keys(TINTS).map((key) => [key, key === 'skin' || key === 'hairColor' ? any(TEMPLATES).look[key] : tint[key]])),
  };
}
