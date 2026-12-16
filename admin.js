// The admin controls. They only open for the Discord account that got the link from /ix-admin.
// What each person may do is decided by IX itself, not by this page.
import { forgetLink, openLine, savedLink } from './line.js';
import { drawPet } from './sprites.js';
import { $, el, toast } from './ui.js';

const ACTIONS = [
  ['feast', 'Royal feast'], ['party', 'Throw a party'], ['zoomies', 'Zoomies'], ['sleep', 'Put to sleep'], ['wake', 'Wake up'],
];

let send = null;
let state = null;
let guildId = '';
let busy = 0;
const touched = new Set(); // Forms with unsaved typing, which an update must not overwrite.

// Parts are only redrawn when their data changes, so nothing closes or jumps while it is being used.
let drawn = {};
function changed(part, data) {
  const text = JSON.stringify(data);
  if (drawn[part] === text) return false;
  drawn[part] = text;
  return true;
}

async function command(op, details = {}) {
  busy += 1;
  try {
    const asked = guildId;
    const reply = await send({ op, guild: asked, ...details });
    if (!send) return reply; // Logged out while waiting.
    if (asked === guildId) show(reply.state); // Unless another server was chosen in the meantime.
    if (!reply.ok) throw new Error(reply.error);
    return reply;
  } catch (error) {
    if (error.asleep || error.dead) sleeping(error);
    throw error;
  } finally {
    busy -= 1;
  }
}

/** Runs something a button started, and shows what happened. */
async function attempt(button, work, success) {
  button.disabled = true;
  try {
    const reply = await work();
    toast(typeof success === 'function' ? success(reply) : success);
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
}

function sleeping(error) {
  $('line').className = 'off';
  $('line-text').textContent = error.dead ? 'This admin link is switched off' : 'IX is not answering';
  if (state) return;
  $('connecting').hidden = false;
  $('connecting-text').textContent = error.dead
    ? 'You can get a new link in Discord, as long as you are an admin.'
    : 'Start IX on your PC, then try again.';
  $('retry').hidden = Boolean(error.dead);
}

function row(left, right) {
  const item = el('li');
  item.append(el('span', left));
  if (right) item.append(el('span', right));
  return item;
}

function ago(time) {
  const minutes = Math.floor((Date.now() - time) / 60_000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h ago`;
  return `${Math.floor(minutes / 1440)} d ago`;
}

function show(next) {
  state = next;
  $('connecting').hidden = true;
  $('line').className = 'on';
  $('line-text').textContent = 'IX is online';
  $('controls').hidden = !state.view;
  $('homeless').hidden = Boolean(state.view);
  if (!state.view) return;

  const { view } = state;
  const { pet, settings } = view;
  guildId = view.guild.id;
  if (changed('guilds', state.guilds)) {
    $('guild').replaceChildren(...state.guilds.map((g) => el('option', g.name, { value: g.id })));
  }
  $('guild').value = guildId;

  $('pet-name').textContent = pet.name;
  $('mood').textContent = `${pet.title} · ${pet.mood}`;
  $('pet').setAttribute('aria-label', `${pet.name} the ${pet.title}. ${pet.mood}.`);
  $('next').textContent = pet.next ? `${pet.next.xp} of ${pet.next.goal} XP to the next stage` : 'Fully evolved';

  const isEgg = pet.stage === 'egg';
  $('meters').hidden = isEgg;
  if (!$('meters').children.length) {
    for (const key of ['Full', 'Happy', 'Energy']) {
      const box = el('div');
      const track = el('span', undefined, { className: 'track' });
      track.append(el('i'));
      box.append(el('dt', key), el('dd'), track);
      $('meters').append(box);
    }
  }
  [pet.fullness, pet.happiness, pet.energy].forEach((value, i) => {
    const box = $('meters').children[i];
    box.querySelector('dd').textContent = `${value}%`;
    box.querySelector('i').style.width = `${value}%`;
  });

  const wanted = isEgg ? [['hatch', 'Hatch the egg']] : ACTIONS.filter(([id]) => id !== (pet.asleep ? 'sleep' : 'wake'));
  if (changed('actions', wanted)) {
    $('actions').replaceChildren(...wanted.map(([action, label]) => {
      const button = el('button', label, { type: 'button' });
      button.onclick = () => attempt(button, () => command('action', { action }),
        ({ posted }) => (posted ? 'Done, and posted in Discord.' : 'Done. Choose a channel in Settings to post it in Discord too.'));
      return button;
    }));
  }

  if (!touched.has('settings') && changed('settings', [guildId, pet.name, settings, view.guild.channels])) {
    $('set-channel').replaceChildren(
      el('option', 'Nowhere yet', { value: '' }),
      ...view.guild.channels.map((c) => el('option', `#${c.name}`, { value: c.id })),
    );
    $('set-name').value = pet.name;
    $('set-channel').value = settings.channelId;
    $('set-speed').value = String(settings.speed);
    $('set-cooldown').value = settings.cooldown;
    $('set-chatty').checked = settings.chatty;
  }
  if (!touched.has('status') && changed('status', state.status)) $('set-status').value = state.status;

  const rows = (id, items, toRow, empty) => {
    if (changed(id, items)) $(id).replaceChildren(...(items.length ? items.map(toRow) : [row(empty)]));
  };
  rows('top', pet.top, (p) => row(p.name, `${p.points} points`), 'Nobody yet. Use /pet in Discord to be first.');
  rows('log', pet.log.map((entry) => [`${entry.who} ${entry.what}`, ago(entry.at)]), (texts) => row(...texts), 'Nothing has happened yet.');
  rows('sayings', state.sayings, sayingRow, 'Only its own thoughts so far. Teach it something.');

  $('admins').hidden = !state.admins;
  if (state.admins) rows('admin-list', state.admins, adminRow, 'Nobody yet. You are the only one who controls IX.');

  $('leave').hidden = guildId === state.home;
  paintPet();
}

function sayingRow(text) {
  const item = row(text);
  const button = el('button', 'Remove', { type: 'button', className: 'plain' });
  button.setAttribute('aria-label', `Remove “${text}”`);
  button.onclick = () => attempt(button, () => command('remove-saying', { text }), 'It forgot that one.');
  item.append(button);
  return item;
}

function adminRow({ id, name, username }) {
  const item = row(`${name} (@${username})`);
  const button = el('button', 'Demote', { type: 'button' });
  careful(button, 'Sure? Press again', () => command('demote', { id }), `${name} can no longer control IX.`);
  item.append(button);
  return item;
}

/** A button for something that cannot be undone asks once more before doing it. */
function careful(button, question, work, success) {
  const label = button.textContent;
  let sure;
  const calm = () => { clearTimeout(sure); sure = undefined; button.textContent = label; };
  button.onclick = () => {
    if (!sure) {
      button.textContent = question;
      sure = setTimeout(calm, 5000);
      return;
    }
    calm();
    attempt(button, work, success);
  };
  return calm;
}

const calmers = [
  careful($('reset'), 'Sure? Its XP and friends are lost', () => command('reset'), 'A new egg has arrived.'),
  careful($('leave'), 'Sure? IX leaves this server', () => command('leave'), 'IX left that server.'),
];

function form(id, work, success) {
  $(id).oninput = () => touched.add(id);
  $(id).onsubmit = (event) => {
    event.preventDefault();
    attempt(event.submitter ?? $(id).querySelector('button'), async () => {
      const reply = await work();
      touched.delete(id);
      delete drawn[id]; // Show what was really saved, such as a tidied-up name.
      if (state) show(state);
      return reply;
    }, success);
  };
}

form('say', async () => {
  await command('say', { text: $('say-text').value });
  $('say-text').value = '';
}, 'Said it in Discord.');
form('settings', () => command('settings', {
  name: $('set-name').value,
  channelId: $('set-channel').value,
  speed: Number($('set-speed').value),
  cooldown: Number($('set-cooldown').value),
  chatty: $('set-chatty').checked,
}), 'Settings saved.');
form('status', () => command('status', { text: $('set-status').value }), 'Status changed.');
form('teach', async () => {
  await command('add-saying', { text: $('new-saying').value });
  $('new-saying').value = '';
}, 'It learned that.');

$('guild').onchange = () => {
  guildId = $('guild').value;
  touched.delete('settings');
  calmers.forEach((calm) => calm());
  command('state', { guild: guildId }).catch((error) => toast(error.message, true));
};
$('retry').onclick = connect;
$('forget').onclick = () => {
  forgetLink();
  closeAdmin();
  toast('Removed from this browser. Your link in Discord brings it back.');
};

async function connect() {
  $('retry').hidden = true;
  $('connecting').hidden = false;
  $('connecting-text').textContent = 'One moment.';
  $('line').className = '';
  $('line-text').textContent = 'Calling IX…';
  await command('state').catch((error) => { if (!error.asleep && !error.dead) sleeping(error); });
}

/** Opens the controls if this visitor is an admin. Returns whether it did. */
export function openAdmin(user) {
  const link = savedLink();
  if (!link || link.o !== user.id) return false;
  send = openLine(link);
  $('admin').hidden = false;
  $('hero').hidden = true;
  connect();
  return true;
}

export function closeAdmin() {
  send = null;
  state = null;
  guildId = '';
  drawn = {};
  touched.clear();
  document.querySelectorAll('#admin form').forEach((f) => f.reset());
  $('admin').hidden = true;
  $('hero').hidden = false;
  $('controls').hidden = true;
  $('homeless').hidden = true;
}

let beat = 0;
export function paintPet(next = beat) {
  beat = next;
  if (state?.view) drawPet($('pet'), { ...state.view.pet, legend: state.view.pet.stage === 'legend' }, beat);
}

const update = () => { if (send && state && !busy && !document.hidden) command('state').catch(() => {}); };
setInterval(update, 60_000);
document.addEventListener('visibilitychange', update);
