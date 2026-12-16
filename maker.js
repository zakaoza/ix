// The design page. Everything that is being made lives in `now`, so one undo covers all of it.
import { createAccount } from './account.js';
import { PARTS, TEMPLATES, TINTS, compose, surprise } from './parts.js';
import { createPainter, drawIcon } from './painter.js';
import { COLORS, SIZE, SelfError, TEXTS, TRAITS, describeTraits, fromCode, toCode } from './self.js';
import { halve, sizeOf } from './shadows.js';
import { $, TEXT_ICONS, el, toast } from './ui.js';

const LONG = ['story', 'voice', 'opening', 'answers'];
const MAX_OWN = 24;

const fromTemplate = ({ look, self }) => ({ ...self, traits: [...self.traits], look: { ...look }, size: 32, icon: compose(look) });
const blank = () => ({
  ...Object.fromEntries(Object.keys(TEXTS).map((key) => [key, ''])),
  traits: [2, 2, 2, 2], aura: '#dfe8fa', look: null, size: 32,
  icon: { colors: compose(TEMPLATES[0].look).colors, pixels: new Uint8Array(SIZE * SIZE) },
});
const copyOf = (state) => structuredClone(state);

/* Saving in this browser. It can be switched off or full, and then the page simply works without it. */
function recall(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}
function remember(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

function lastDraft() {
  const saved = recall('ix-draft');
  const { colors, pixels } = saved?.icon ?? {};
  if (colors?.length !== COLORS || pixels?.length !== SIZE * SIZE || saved.traits?.length !== TRAITS.length) return null;
  return { ...blank(), ...saved, size: saved.size === 16 ? 16 : 32, icon: { colors, pixels: Uint8Array.from(pixels) } };
}

let now = lastDraft() ?? fromTemplate(TEMPLATES[0]);
const past = [];
const future = [];

/** Call this right before changing `now`. */
function before() {
  past.push(copyOf(now));
  if (past.length > 100) past.shift();
  future.length = 0;
}
function replace(state) {
  before();
  now = state;
  changed();
}
function step(from, to) {
  if (!from.length) return;
  to.push(copyOf(now));
  now = from.pop();
  changed();
}
$('undo').addEventListener('click', () => step(past, future));
$('redo').addEventListener('click', () => step(future, past));
document.addEventListener('keydown', (event) => {
  if (!(event.ctrlKey || event.metaKey) || event.target.matches('textarea, input:not([type=range], [type=color], [type=checkbox])')) return;
  const key = event.key.toLowerCase();
  if (key !== 'z' && key !== 'y') return;
  event.preventDefault();
  if (key === 'y' || event.shiftKey) step(future, past); else step(past, future);
});

/* Tabs */
function openTab(name) {
  for (const button of $('tabs').children) {
    const on = button.dataset.tab === name;
    button.setAttribute('aria-pressed', on);
    $(button.dataset.tab).hidden = !on;
  }
}
$('tabs').addEventListener('click', (event) => { if (event.target.dataset.tab) openTab(event.target.dataset.tab); });

/* Look */
function dress(look) {
  now.look = look;
  now.icon = compose(look);
  if (now.size === 16) now.icon.pixels = halve(now.icon.pixels);
}
const restyle = (change) => {
  const look = { ...(now.look ?? TEMPLATES[0].look), ...change };
  before();
  dress(look);
  changed();
};
$('surprise').addEventListener('click', () => restyle(surprise()));
$('parts').append(...Object.entries(PARTS).map(([part, { label, options }]) => {
  const group = el('fieldset');
  const chips = el('div', undefined, { className: 'chips' });
  chips.append(...Object.entries(options).map(([value, text]) => {
    const button = el('button', text, { type: 'button' });
    Object.assign(button.dataset, { part, value });
    button.addEventListener('click', () => restyle({ [part]: value }));
    return button;
  }));
  const legend = el('legend', label);
  legend.dataset.icon = { hair: 'bow', eyes: 'eye', mouth: 'smile', halo: 'halo', wings: 'wings' }[part];
  group.append(legend, chips);
  return group;
}));

/** A control that changes many times while it is being used, but has to be undone in one go. */
function live(input, set) {
  let busy = false;
  input.addEventListener('input', () => {
    if (!busy) before();
    busy = true;
    set(input.value);
    changed();
  });
  input.addEventListener('change', () => { busy = false; });
  input.addEventListener('blur', () => { busy = false; });
  return input;
}
const tints = Object.entries(TINTS).map(([key, label]) => {
  const input = live(el('input', undefined, { type: 'color' }), (value) => {
    dress({ ...(now.look ?? TEMPLATES[0].look), [key]: value });
  });
  const row = el('label', label);
  row.append(input);
  $('tints').append(row);
  return [key, input];
});

/* Character */
const HINTS = {
  voice: 'Short and dreamy, ends with a question', catchphrase: 'The light is kind today.', opening: 'What it says when it arrives', answers: 'Yes? | Hm? | I am here',
  likes: 'tea, thunder, old maps', avoid: 'school, spiders',
};
const fields = Object.entries(TEXTS).map(([key, { label, max }]) => {
  const box = el('div', undefined, { className: LONG.includes(key) ? 'wide' : '' });
  const name = el('label', label, { htmlFor: `f-${key}` });
  name.dataset.icon = TEXT_ICONS[key];
  const left = el('span');
  name.append(left);
  const input = live(el(LONG.includes(key) ? 'textarea' : 'input', undefined, { id: `f-${key}`, maxLength: max, autocomplete: 'off', placeholder: HINTS[key] ?? '' }), (value) => { now[key] = value; });
  if (key === 'story') input.rows = 4;
  box.append(name, input);
  if (key === 'answers') box.append(el('p', 'Your self can say this for you when you are pinged. Put | between lines and it picks one each time. Switch it on below, under Auto reply.', { className: 'note' }));
  $('fields').append(box);
  return { key, input, left, max };
});
const traits = TRAITS.map(([low, high], i) => {
  const row = el('div', undefined, { className: 'trait' });
  const input = live(el('input', undefined, { type: 'range', min: 0, max: 4, step: 1 }), (value) => { now.traits[i] = Number(value); });
  input.setAttribute('aria-label', `${low} to ${high}`);
  row.append(el('span', low), input, el('span', high));
  $('traits').append(row);
  return input;
});
live($('aura'), (value) => { now.aura = value; });

const painter = createPainter({ design: () => now, before, changed: () => changed() });

/* Showing it all */
let account;
let saving;
function changed() {
  drawIcon($('portrait'), now.icon);
  drawIcon($('avatar'), now.icon, now.aura);
  $('preview').style.setProperty('--aura', now.aura);
  $('p-name').textContent = now.name || 'No name yet';
  $('p-title').textContent = now.title;
  $('p-traits').textContent = describeTraits(now.traits).join(', ');
  $('c-name').textContent = `${now.name || 'No name yet'} (by you)`;
  $('c-text').textContent = now.opening || '*lands softly* Hello.';
  for (const button of $('parts').querySelectorAll('button')) button.setAttribute('aria-pressed', now.look?.[button.dataset.part] === button.dataset.value);
  for (const [key, input] of tints) input.value = (now.look ?? TEMPLATES[0].look)[key];
  for (const { key, input, left, max } of fields) {
    if (input.value !== now[key]) input.value = now[key];
    left.textContent = `${now[key].length}/${max}`;
  }
  traits.forEach((input, i) => { input.value = now.traits[i]; });
  $('aura').value = now.aura;
  $('undo').disabled = !past.length;
  $('redo').disabled = !future.length;
  painter.show();
  account?.refresh();
  clearTimeout(saving);
  saving = setTimeout(save, 400);
}
const save = () => remember('ix-draft', { ...now, icon: { colors: now.icon.colors, pixels: Array.from(now.icon.pixels) } });
window.addEventListener('pagehide', save);

/* Templates */
function tile(self, title, choose) {
  const item = el('li');
  const button = el('button', undefined, { type: 'button', className: 'pick' });
  const picture = el('canvas', undefined, { width: SIZE, height: SIZE });
  drawIcon(picture, self.icon, self.aura);
  button.append(picture, el('b', self.name || 'Blank'), el('span', title));
  button.addEventListener('click', choose);
  item.append(button);
  return item;
}
const use = (make, text) => () => { replace(make()); toast(text); };
$('template-list').append(
  ...TEMPLATES.map((template) => tile(fromTemplate(template), template.self.title, use(() => fromTemplate(template), `${template.self.name} is ready to change. Undo brings back what you had.`))),
  tile(blank(), 'Paint everything yourself', () => { replace(blank()); openTab('paint'); toast('An empty canvas. Undo brings back what you had.'); }),
);

const opened = (self) => copyOf({ ...self, look: null, size: sizeOf(self.icon.pixels) });
const ownCodes = () => (Array.isArray(recall('ix-own')) ? recall('ix-own') : []).filter((code) => typeof code === 'string');
async function showOwn() {
  const tiles = [];
  for (const code of ownCodes()) {
    try {
      const self = await fromCode(code);
      const item = tile(self, self.title, use(() => opened(self), `${self.name} is open. Undo brings back what you had.`));
      const drop = el('button', '×', { type: 'button', className: 'drop' });
      drop.setAttribute('aria-label', `Remove ${self.name} from my templates`);
      drop.addEventListener('click', () => { remember('ix-own', ownCodes().filter((c) => c !== code)); showOwn(); });
      item.append(drop);
      tiles.push(item);
    } catch { /* Damaged, so there is nothing to show. */ }
  }
  $('own-list').replaceChildren(...tiles);
  $('own').hidden = !tiles.length;
}

/* Codes */
async function attempt(action) {
  try {
    await action();
  } catch (error) {
    if (!(error instanceof SelfError)) console.error(error);
    toast(error instanceof SelfError ? error.message : 'That did not work. Try again.', true);
  }
}
async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    toast(done);
  } catch {
    $('code').value = text;
    $('code').select();
    toast('Your browser did not allow copying. It is in the box below: press Ctrl+C there.', true);
  }
}
$('copy').addEventListener('click', () => attempt(async () => copy(await toCode(now), 'Copied. Now type /self new in Discord.')));
$('share').addEventListener('click', () => attempt(async () => copy(`${location.origin}${location.pathname}#self=${await toCode(now)}`, 'Link copied. Whoever opens it can start from your design.')));
$('keep').addEventListener('click', () => attempt(async () => {
  const code = await toCode(now);
  const others = ownCodes().filter((c) => c !== code);
  if (others.length >= MAX_OWN) throw new SelfError(`You can keep ${MAX_OWN} templates. Remove one first.`);
  if (!remember('ix-own', [code, ...others])) throw new SelfError('This browser does not allow saving. Copy your code and keep it somewhere instead.');
  await showOwn();
  toast(`${now.name} is in My templates, at the top.`);
}));

async function open(code) {
  const self = await fromCode(code);
  replace(opened(self));
  toast(`${self.name} is open. Undo brings back what you had.`);
}
$('open').addEventListener('submit', (event) => {
  event.preventDefault();
  attempt(async () => {
    await open($('code').value);
    $('code').value = '';
    $('workshop').scrollIntoView({ behavior: 'smooth' });
  });
});
function openLink() {
  if (!location.hash.startsWith('#self=')) return;
  const code = location.hash.slice(6);
  history.replaceState(null, '', location.pathname + location.search);
  attempt(() => open(code));
}
window.addEventListener('hashchange', openLink);

openTab('look');
changed();
showOwn();
openLink();
account = createAccount({
  design: () => now,
  tile,
  open: (code) => attempt(async () => {
    await open(code);
    $('workshop').scrollIntoView({ behavior: 'smooth' });
  }),
});
