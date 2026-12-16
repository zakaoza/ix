// What a self is, and the code that carries one from the website to Discord.
// The website and the bot both use this file, so they always agree.

export const SIZE = 32;
export const COLORS = 15; // Colour 0 means "nothing here", so the aura shows through.
export const MAX_CODE = 4000; // The most that fits in a Discord text box.

export const TEXTS = {
  name: { label: 'Name', max: 24 },
  title: { label: 'Title', max: 40 },
  story: { label: 'Story', max: 400 },
  likes: { label: 'Likes', max: 120 },
  dislikes: { label: 'Dislikes', max: 120 },
  voice: { label: 'How it talks', max: 200 },
  catchphrase: { label: 'Catchphrase', max: 80 },
  opening: { label: 'First words', max: 200 },
  answers: { label: 'When somebody calls you', max: 200 },
  avoid: { label: 'Never talks about', max: 150 },
};
export const TRAITS = [['Shy', 'Loud'], ['Gentle', 'Cheeky'], ['Sleepy', 'Energetic'], ['Silly', 'Serious']];

export class SelfError extends Error {}

const COLOR = /^#[0-9a-f]{6}$/;

/** Returns a tidy copy, or explains what has to change. Nothing unknown gets through. */
export function clean(input) {
  const self = {};
  for (const [key, { label, max }] of Object.entries(TEXTS)) {
    const text = String(input?.[key] ?? '').normalize('NFC').replace(/\p{Cc}+/gu, ' ').trim();
    if (text.length > max) throw new SelfError(`${label} can be at most ${max} characters.`);
    self[key] = text;
  }
  if (!self.name) throw new SelfError('Give it a name first.');
  if (!/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} .'’-]*$/u.test(self.name)) {
    throw new SelfError("The name can use letters, numbers, spaces and . ' - only.");
  }
  if (/discord|clyde|^(everyone|here|system|ix)$/i.test(self.name)) throw new SelfError('Discord does not allow that name. Choose another.');

  self.traits = TRAITS.map((_, i) => Number(input.traits?.[i] ?? 2));
  if (!self.traits.every((n) => Number.isInteger(n) && n >= 0 && n <= 4)) throw new SelfError('The personality is not complete.');
  self.aura = String(input.aura ?? '').toLowerCase();
  if (!COLOR.test(self.aura)) throw new SelfError('Choose an aura colour.');

  const colors = Array.from(input.icon?.colors ?? [], (c) => String(c).toLowerCase());
  const pixels = Uint8Array.from(input.icon?.pixels ?? []);
  if (colors.length !== COLORS || !colors.every((c) => COLOR.test(c)) || pixels.length !== SIZE * SIZE || pixels.some((p) => p > COLORS)) {
    throw new SelfError('The icon is not complete.');
  }
  if (pixels.filter(Boolean).length < 8) throw new SelfError('Paint an icon first.');
  self.icon = { colors, pixels };
  return self;
}

const toText = (bytes) => btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join(''))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const toBytes = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

async function squeeze(bytes, Stream, limit = Infinity) {
  const parts = [];
  let size = 0;
  for await (const part of new Blob([bytes]).stream().pipeThrough(new Stream('deflate-raw'))) {
    size += part.length;
    if (size > limit) throw new SelfError('That code is too big.');
    parts.push(part);
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer());
}

export async function toCode(input) {
  const self = clean(input);
  const halves = new Uint8Array((SIZE * SIZE) / 2);
  self.icon.pixels.forEach((p, i) => { halves[i >> 1] |= i % 2 ? p : p << 4; });
  const plain = JSON.stringify([
    ...Object.keys(TEXTS).map((key) => self[key]),
    self.traits.join(''), self.aura.slice(1), self.icon.colors.map((c) => c.slice(1)).join(''), toText(halves),
  ]);
  const code = `IX1.${toText(await squeeze(new TextEncoder().encode(plain), CompressionStream))}`;
  if (code.length > MAX_CODE) throw new SelfError('This self is a bit too big for Discord. Shorten the story or use fewer details in the icon.');
  return code;
}

export async function fromCode(text) {
  const code = String(text ?? '').replace(/[\s`]+/g, '');
  if (!code.startsWith('IX1.')) throw new SelfError('That is not a code from the IX website. It starts with IX1.');
  if (code.length > MAX_CODE) throw new SelfError('That code is too big.');
  let parts;
  try {
    parts = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await squeeze(toBytes(code.slice(4)), DecompressionStream, 20_000)));
  } catch {
    throw new SelfError('That code is damaged or not complete. Copy it again with the button on the website.');
  }
  const keys = Object.keys(TEXTS);
  if (!Array.isArray(parts) || parts.length !== keys.length + 4 || !parts.every((p) => typeof p === 'string')) {
    throw new SelfError('That code is damaged or not complete. Copy it again with the button on the website.');
  }
  const [traits, aura, colors, halves] = parts.slice(keys.length);
  let bytes;
  try { bytes = toBytes(halves); } catch { bytes = []; }
  return clean({
    ...Object.fromEntries(keys.map((key, i) => [key, parts[i]])),
    traits: [...traits].map(Number),
    aura: `#${aura}`,
    icon: {
      colors: (colors.match(/.{6}/g) ?? []).map((c) => `#${c}`),
      pixels: Array.from(bytes).flatMap((b) => [b >> 4, b & 15]),
    },
  });
}

const DEGREES = ['very', 'rather', null, 'rather', 'very'];
/** For example ['very shy', 'rather cheeky']. A slider in the middle says nothing. */
export const describeTraits = (traits) => traits.flatMap((value, i) =>
  (DEGREES[value] ? [`${DEGREES[value]} ${TRAITS[i][value < 2 ? 0 : 1].toLowerCase()}`] : []));
