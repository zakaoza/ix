// The 32x32 painter, and drawing icons everywhere else on the page.
import { SIZE } from './self.js';
import { $, el } from './ui.js';

const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** Draws an icon on a 32x32 canvas. Without an aura the empty pixels stay see-through. */
export function drawIcon(canvas, { colors, pixels }, aura) {
  const image = new ImageData(SIZE, SIZE);
  const palette = [aura, ...colors].map((c) => c && rgb(c));
  pixels.forEach((p, i) => { if (palette[p]) image.data.set([...palette[p], 255], i * 4); });
  canvas.getContext('2d').putImageData(image, 0, 0);
}

const TOOLS = { pen: 'Pen', big: 'Big brush', fill: 'Fill', erase: 'Eraser', pick: 'Pick colour' };

/**
 * `icon()` gives the icon that is being painted. `before()` is called once before every change,
 * so it can be undone, and `changed()` after every stroke step.
 */
export function createPainter({ icon, aura, before, changed }) {
  const easel = $('easel');
  const paint = easel.getContext('2d');
  const small = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
  const cell = easel.width / SIZE;
  let tool = 'pen';
  let color = 1;
  let last = null; // The previous pixel of the stroke that is being drawn
  let cursor = null; // Only shown while the keyboard is used

  const cells = ([x, y]) => {
    const list = tool === 'big' ? [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]] : [[x, y]];
    return ($('mirror').checked ? [...list, ...list.map(([a, b]) => [SIZE - 1 - a, b])] : list)
      .filter(([a, b]) => a >= 0 && a < SIZE && b >= 0 && b < SIZE);
  };

  function fill([x, y], to) {
    const { pixels } = icon();
    const from = pixels[y * SIZE + x];
    if (from === to) return;
    const todo = [[x, y]];
    while (todo.length) {
      const [a, b] = todo.pop();
      if (a < 0 || a >= SIZE || b < 0 || b >= SIZE || pixels[b * SIZE + a] !== from) continue;
      pixels[b * SIZE + a] = to;
      todo.push([a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]);
    }
  }

  function dab(at) {
    const { pixels } = icon();
    if (tool === 'fill') for (const spot of cells(at)) fill(spot, color);
    else for (const [x, y] of cells(at)) pixels[y * SIZE + x] = tool === 'erase' ? 0 : color;
  }

  function begin(at) {
    if (tool === 'pick') {
      const found = icon().pixels[at[1] * SIZE + at[0]];
      if (found) color = found;
      tool = found ? 'pen' : 'erase';
      show();
      return;
    }
    before();
    dab(at);
    last = tool === 'fill' ? null : at;
    changed();
  }

  /** Fills the gap when the pointer moves faster than it reports. */
  function drag([x, y]) {
    const [fromX, fromY] = last;
    const steps = Math.max(Math.abs(x - fromX), Math.abs(y - fromY));
    for (let i = 1; i <= steps; i += 1) dab([Math.round(fromX + ((x - fromX) * i) / steps), Math.round(fromY + ((y - fromY) * i) / steps)]);
    last = [x, y];
    if (steps) changed();
  }

  const spotOf = (event) => {
    const box = easel.getBoundingClientRect();
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height].map((n) => Math.min(SIZE - 1, Math.max(0, Math.floor(n * SIZE))));
  };
  easel.addEventListener('pointerdown', (event) => {
    if (event.button) return;
    cursor = null;
    easel.setPointerCapture(event.pointerId);
    begin(spotOf(event));
  });
  easel.addEventListener('pointermove', (event) => { if (last) drag(spotOf(event)); });
  for (const end of ['pointerup', 'pointercancel']) easel.addEventListener(end, () => { last = null; });

  const MOVES = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  easel.addEventListener('keydown', (event) => {
    if (!MOVES[event.key] && event.key !== ' ') return;
    event.preventDefault();
    cursor ??= [16, 16];
    if (event.key === ' ') {
      begin(cursor);
      last = null;
    } else cursor = cursor.map((n, i) => Math.min(SIZE - 1, Math.max(0, n + MOVES[event.key][i])));
    $('spot').textContent = `Column ${cursor[0] + 1}, row ${cursor[1] + 1}`;
    show();
  });
  easel.addEventListener('blur', () => { cursor = null; show(); });

  $('tools').append(...Object.entries(TOOLS).map(([key, label]) => {
    const button = el('button', label, { type: 'button' });
    button.dataset.tool = key;
    button.addEventListener('click', () => { tool = key; show(); });
    return button;
  }));
  $('swatches').append(...icon().colors.map((_, i) => {
    const button = el('button', undefined, { type: 'button' });
    button.setAttribute('aria-label', `Colour ${i + 1}`);
    button.addEventListener('click', () => {
      color = i + 1;
      if (tool === 'erase' || tool === 'pick') tool = 'pen';
      show();
    });
    return button;
  }));
  // "input" comes many times while a colour is being chosen, "change" once at the end.
  let choosing = false;
  $('recolor').addEventListener('input', (event) => {
    if (!choosing) before();
    choosing = true;
    icon().colors[color - 1] = event.target.value;
    changed();
  });
  $('recolor').addEventListener('change', () => { choosing = false; });
  $('grid').addEventListener('change', () => show());
  $('clear').addEventListener('click', () => { before(); icon().pixels.fill(0); changed(); });

  function show() {
    const now = icon();
    paint.fillStyle = aura();
    paint.fillRect(0, 0, easel.width, easel.height);
    // Small dots mark the empty pixels.
    paint.fillStyle = 'rgb(255 255 255 / 0.8)';
    now.pixels.forEach((p, i) => { if (!p) paint.fillRect((i % SIZE) * cell + cell / 2 - 2, Math.floor(i / SIZE) * cell + cell / 2 - 2, 4, 4); });
    drawIcon(small, now);
    paint.imageSmoothingEnabled = false;
    paint.drawImage(small, 0, 0, easel.width, easel.height);
    if ($('grid').checked) {
      for (let i = 1; i < SIZE; i += 1) {
        paint.fillStyle = i === SIZE / 2 ? 'rgb(58 63 75 / 0.55)' : `rgb(58 63 75 / ${i % 8 ? 0.1 : 0.28})`;
        paint.fillRect(i * cell, 0, 1, easel.height);
        paint.fillRect(0, i * cell, easel.width, 1);
      }
    }
    if (cursor) {
      paint.lineWidth = 4;
      paint.strokeStyle = '#3a3f4b';
      paint.strokeRect(cursor[0] * cell, cursor[1] * cell, cell, cell);
    }
    for (const button of $('tools').children) button.setAttribute('aria-pressed', button.dataset.tool === tool);
    [...$('swatches').children].forEach((button, i) => {
      button.style.setProperty('--color', now.colors[i]);
      button.setAttribute('aria-pressed', i + 1 === color);
    });
    $('recolor').value = now.colors[color - 1];
  }
  return { show };
}
