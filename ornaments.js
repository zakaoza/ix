// The decoration: wings and a turning halo around the pet, drifting feathers,
// and a soft light that follows the pointer across the glass.

const SVG = 'http://www.w3.org/2000/svg';

function svg(tag, attributes = {}, children = []) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}

/** One feather lying along the x axis, with its root at 0,0. */
function feather(length, width) {
  const l = length;
  const w = width;
  return [
    svg('path', {
      class: 'vane',
      d: `M0 0C${l * 0.15} ${-w} ${l * 0.7} ${-w * 1.1} ${l} ${-w * 0.1}C${l * 0.8} ${w * 0.8} ${l * 0.25} ${w * 0.8} 0 0Z`,
    }),
    svg('path', { class: 'quill', d: `M0 0Q${l * 0.5} ${-w * 0.3} ${l * 0.9} ${-w * 0.1}` }),
  ];
}

/** A wing is three rows of feathers fanned out from the shoulder, longest at the back. */
function wing(side) {
  const rows = [
    { count: 9, from: -62, to: 48, long: 250, short: 120, width: 25 },
    { count: 8, from: -58, to: 42, long: 178, short: 92, width: 22 },
    { count: 6, from: -52, to: 34, long: 108, short: 62, width: 18 },
  ];
  const feathers = rows.flatMap(({ count, from, to, long, short, width }) =>
    Array.from({ length: count }, (_, i) => {
      const t = i / (count - 1);
      const length = long - (long - short) * t ** 1.3;
      return svg('g', { transform: `rotate(${from + (to - from) * t})` }, feather(length, width));
    }).reverse());
  const left = side === 'left';
  return svg('svg', { class: `wing ${side}`, viewBox: left ? '-270 -240 280 360' : '-10 -240 280 360', 'aria-hidden': 'true' },
    [svg('g', left ? { transform: 'scale(-1 1)' } : {}, feathers)]);
}

function halo() {
  const parts = [146, 152, 186].map((r) => svg('circle', { r }));
  for (let i = 0; i < 48; i += 1) {
    const big = i % 4 === 0;
    const spin = `rotate(${i * 7.5})`;
    parts.push(svg('path', { transform: spin, d: big ? 'M0-158V-180' : 'M0-158V-166' }));
    if (big) parts.push(svg('path', { class: 'gem', transform: spin, d: 'M0-198L4-190L0-182L-4-190Z' }));
  }
  return svg('svg', { class: 'rays', viewBox: '-200 -200 400 400', 'aria-hidden': 'true' }, parts);
}

for (const nest of document.querySelectorAll('.nest')) nest.prepend(wing('left'), wing('right'), halo());

const sky = document.getElementById('sky');
for (let i = 0; i < 9; i += 1) {
  const drifting = svg('svg', { class: 'feather', viewBox: '-4 -14 70 28' }, feather(60, 10));
  drifting.style.setProperty('--x', `${(i * 41 + 7) % 100}%`);
  drifting.style.setProperty('--size', `${26 + ((i * 13) % 24)}px`);
  drifting.style.setProperty('--time', `${22 + ((i * 7) % 16)}s`);
  drifting.style.setProperty('--delay', `${-i * 4.3}s`);
  sky.append(drifting);
}

document.addEventListener('pointermove', (event) => {
  const glass = event.target.closest?.('.glass');
  if (!glass) return;
  const box = glass.getBoundingClientRect();
  glass.style.setProperty('--mx', `${event.clientX - box.left}px`);
  glass.style.setProperty('--my', `${event.clientY - box.top}px`);
}, { passive: true });
