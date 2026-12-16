// The painter for 32x32 and 16x16, and drawing icons everywhere else on the page.
import { fillingZoom, loadPicture, pixelate, sample } from './photo.js';
import { SIZE } from './self.js';
import { DARKNESS, halve, shadow } from './shadows.js';
import { $, el, toast } from './ui.js';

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
 * `design()` gives what is being made: its icon, aura and size. A 16x16 icon is kept as 32x32 with blocks of 2x2,
 * so codes and Discord need not know the difference. `before()` is called once before every change,
 * so it can be undone, and `changed()` after every stroke step.
 */
export function createPainter({ design, before: remember, changed }) {
  const icon = () => design().icon;
  const size = () => design().size;
  const easel = $('easel');
  const paint = easel.getContext('2d');
  const small = Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE });
  let tool = 'pen';
  let color = 1;
  let last = null; // The previous pixel of the stroke that is being drawn
  let cursor = null; // Only shown while the keyboard is used
  let photo = null; // The picture that is being fitted, until something else is done

  /** Painting on it means the picture is done. The sliders would wipe that painting out. */
  function before() {
    photo = null;
    remember();
  }

  const cells = ([x, y]) => {
    const list = tool === 'big' ? [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]] : [[x, y]];
    return ($('mirror').checked ? [...list, ...list.map(([a, b]) => [size() - 1 - a, b])] : list)
      .filter(([a, b]) => a >= 0 && a < size() && b >= 0 && b < size());
  };

  /** Colours one square of the grid, which is 2x2 pixels in a 16x16 icon. */
  function put([x, y], to) {
    const block = SIZE / size();
    for (let b = 0; b < block; b += 1) for (let a = 0; a < block; a += 1) icon().pixels[(y * block + b) * SIZE + x * block + a] = to;
  }
  const at = ([x, y]) => icon().pixels[(y * SIZE + x) * (SIZE / size())];

  function fill([x, y], to) {
    const from = at([x, y]);
    if (from === to) return;
    const todo = [[x, y]];
    while (todo.length) {
      const [a, b] = todo.pop();
      if (a < 0 || a >= size() || b < 0 || b >= size() || at([a, b]) !== from) continue;
      put([a, b], to);
      todo.push([a - 1, b], [a + 1, b], [a, b - 1], [a, b + 1]);
    }
  }

  function dab(spot) {
    if (tool === 'fill') for (const one of cells(spot)) fill(one, color);
    else for (const one of cells(spot)) put(one, tool === 'erase' ? 0 : color);
  }

  function begin(spot) {
    if (tool === 'pick') {
      const found = at(spot);
      if (found) color = found;
      tool = found ? 'pen' : 'erase';
      show();
      return;
    }
    before();
    dab(spot);
    last = tool === 'fill' ? null : spot;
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
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height].map((n) => Math.min(size() - 1, Math.max(0, Math.floor(n * size()))));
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
    cursor ??= [size() / 2, size() / 2];
    if (event.key === ' ') {
      begin(cursor);
      last = null;
    } else cursor = cursor.map((n, i) => Math.min(size() - 1, Math.max(0, n + MOVES[event.key][i])));
    $('spot').textContent = `Column ${cursor[0] + 1}, row ${cursor[1] + 1}`;
    show();
  });
  easel.addEventListener('blur', () => { cursor = null; show(); });

  $('tools').append(...Object.entries(TOOLS).map(([key, label]) => {
    const button = el('button', label, { type: 'button' });
    button.dataset.tool = key;
    button.dataset.icon = { pen: 'feather', big: 'brush', fill: 'drop', erase: 'eraser', pick: 'pick' }[key];
    button.addEventListener('click', () => { tool = key; show(); });
    return button;
  }));
  for (const button of $('sizes').children) {
    button.addEventListener('click', () => {
      const wanted = Number(button.dataset.size);
      if (wanted === size()) return;
      if (fitting()) {
        remember();
        design().size = wanted;
        fit();
        return;
      }
      before();
      design().size = wanted;
      cursor = null;
      if (wanted === 16 && icon().pixels.some(Boolean)) {
        icon().pixels = halve(icon().pixels);
        toast('Your icon is 16x16 now. Undo brings the small details back.');
      }
      changed();
    });
  }

  /* A picture. The sliders work until you paint, undo or choose a template. */
  const SLIDERS = { zoom: $('photo-zoom'), x: $('photo-x'), y: $('photo-y') };
  const fitting = () => photo && photo.pixels === icon().pixels;
  function fit() {
    const view = Object.fromEntries(Object.entries(SLIDERS).map(([key, input]) => [key, input.value / 100]));
    Object.assign(icon(), pixelate(sample(photo.picture, size(), view), size(), photo.spare));
    photo.pixels = icon().pixels;
    cursor = null;
    changed();
  }
  async function usePicture(file) {
    if (!file) return;
    let picture;
    try {
      picture = await loadPicture(file);
    } catch {
      toast('This browser cannot open that file as a picture. Try a PNG or JPG.', true);
      return;
    }
    remember();
    photo = { picture, spare: [...icon().colors] };
    SLIDERS.zoom.value = fillingZoom(picture) * 100;
    SLIDERS.x.value = 50;
    SLIDERS.y.value = 50;
    fit();
    toast('Your picture is an icon now. Fit it with the sliders, or paint on it. Undo brings back what you had.');
  }
  $('photo-pick').addEventListener('click', () => $('photo-file').click());
  $('photo-file').addEventListener('change', (event) => {
    usePicture(event.target.files[0]);
    event.target.value = ''; // So the same picture can be chosen again
  });
  let sliding = false;
  for (const input of Object.values(SLIDERS)) {
    input.addEventListener('input', () => {
      if (!sliding) remember();
      sliding = true;
      fit();
    });
    for (const end of ['change', 'blur']) input.addEventListener(end, () => { sliding = false; });
  }
  $('photo-done').addEventListener('click', () => { photo = null; show(); $('photo-pick').focus(); });
  // Anywhere on the page, because a picture that misses would replace the page.
  document.addEventListener('dragover', (event) => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); });
  document.addEventListener('drop', (event) => {
    if (!event.dataTransfer.files.length) return;
    event.preventDefault();
    if (!$('paint').hidden) usePicture(event.dataTransfer.files[0]);
  });

  $('shadow').addEventListener('change', () => show());
  $('stamp').addEventListener('click', () => {
    const figure = shadow(size());
    before();
    icon().pixels.forEach((p, i, all) => { all[i] = p || figure[i]; });
    changed();
  });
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
    const cell = easel.width / size();
    paint.fillStyle = design().aura;
    paint.fillRect(0, 0, easel.width, easel.height);
    if ($('shadow').checked) {
      const pixel = easel.width / SIZE;
      shadow(size()).forEach((p, i) => {
        paint.fillStyle = `rgb(36 44 84 / ${DARKNESS[p] ?? 0})`;
        if (p) paint.fillRect((i % SIZE) * pixel, Math.floor(i / SIZE) * pixel, pixel, pixel);
      });
    }
    // Small dots mark the empty squares. The painting covers the others.
    paint.fillStyle = 'rgb(255 255 255 / 0.8)';
    for (let y = 0; y < size(); y += 1) for (let x = 0; x < size(); x += 1) paint.fillRect((x + 0.5) * cell - 2, (y + 0.5) * cell - 2, 4, 4);
    drawIcon(small, now);
    paint.imageSmoothingEnabled = false;
    paint.drawImage(small, 0, 0, easel.width, easel.height);
    if ($('grid').checked) {
      for (let i = 1; i < size(); i += 1) {
        paint.fillStyle = i === size() / 2 ? 'rgb(58 63 75 / 0.55)' : `rgb(58 63 75 / ${i % (size() / 4) ? 0.1 : 0.28})`;
        paint.fillRect(i * cell, 0, 1, easel.height);
        paint.fillRect(0, i * cell, easel.width, 1);
      }
    }
    if (cursor) {
      paint.lineWidth = 4;
      paint.strokeStyle = '#3a3f4b';
      paint.strokeRect(cursor[0] * cell, cursor[1] * cell, cell, cell);
    }
    easel.setAttribute('aria-label', `Icon painter, ${size()} by ${size()}. Move with the arrow keys and paint with the space bar.`);
    for (const button of $('sizes').children) button.setAttribute('aria-pressed', Number(button.dataset.size) === size());
    $('stamp').hidden = !$('shadow').checked;
    $('photo').hidden = !fitting();
    for (const button of $('tools').children) button.setAttribute('aria-pressed', button.dataset.tool === tool);
    [...$('swatches').children].forEach((button, i) => {
      button.style.setProperty('--color', now.colors[i]);
      button.setAttribute('aria-pressed', i + 1 === color);
    });
    $('recolor').value = now.colors[color - 1];
  }
  return { show };
}
