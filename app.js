import { closeAdmin, openAdmin, paintPet } from './admin.js';
import { keepLink, savedLink } from './line.js';
import { drawPet } from './sprites.js';
import { $, el, toast } from './ui.js';

// IX's public ID. It is not a secret: it is part of every invite link.
const CLIENT_ID = '1582738647197949984';
const DISCORD = 'https://discord.com';
const API = `${DISCORD}/api/v10`;
const CDN = 'https://cdn.discordapp.com';
// View Channels + Send Messages + Embed Links. Nothing else.
const PERMISSIONS = '19456';
const CAN_INVITE = 0x8n | 0x20n; // Administrator or Manage Server

// Must match a redirect saved on the app's OAuth2 page in the Discord developer portal.
const HOME = location.origin + location.pathname.replace(/index\.html$/, '');


// ---- Logging in -------------------------------------------------------------
// Discord sends the visitor back here with a pass that only this browser tab keeps.
// There is no server, so nobody else ever receives it.

function logIn() {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('ix-state', state);
  const url = new URL(`${DISCORD}/oauth2/authorize`);
  url.search = new URLSearchParams({
    client_id: CLIENT_ID, response_type: 'token', redirect_uri: HOME, scope: 'identify guilds', state,
  });
  location.assign(url);
}

function logOut() {
  sessionStorage.removeItem('ix-login');
  closeAdmin();
  show(null);
}

/** Picks up the pass when Discord has just sent the visitor back. */
function finishLogin() {
  const reply = new URLSearchParams(location.hash.slice(1) || location.search);
  if (!reply.has('access_token') && !reply.has('error')) return;
  history.replaceState(null, '', HOME); // Keep the pass out of the address bar and the history.

  const expected = sessionStorage.getItem('ix-state');
  sessionStorage.removeItem('ix-state');
  if (reply.get('error') === 'access_denied') toast('Login cancelled.');
  else if (!expected || reply.get('state') !== expected || !reply.has('access_token')) {
    toast('That login did not work. Try again.', true);
  } else {
    sessionStorage.setItem('ix-login', JSON.stringify({
      token: reply.get('access_token'),
      expires: Date.now() + Number(reply.get('expires_in') || 0) * 1000,
    }));
  }
}

function savedLogin() {
  try {
    const login = JSON.parse(sessionStorage.getItem('ix-login'));
    return login && login.expires > Date.now() ? login : null;
  } catch {
    return null;
  }
}

async function ask(path, token) {
  let reply;
  try {
    reply = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } });
  } catch {
    throw new Error('Discord could not be reached. Check your connection and reload the page.');
  }
  if (reply.status === 401) throw Object.assign(new Error('Your login has expired. Log in again.'), { expired: true });
  if (reply.status === 429) throw new Error('Discord asks you to slow down. Wait a moment and reload the page.');
  if (!reply.ok) throw new Error('Discord had a problem. Try again in a moment.');
  return reply.json();
}

// ---- Showing things ---------------------------------------------------------

function show(user, guilds = []) {
  $('account').hidden = !user;
  $('servers').hidden = !user;
  $('welcome').hidden = Boolean(user);
  $('title').textContent = user ? `Hello, ${user.global_name || user.username}` : 'IX';
  $('lead').textContent = 'A small angelic pet that your whole Discord server raises together.';
  if (!user) return;

  $('who').textContent = user.global_name || user.username;
  $('face').src = user.avatar
    ? `${CDN}/avatars/${user.id}/${user.avatar}.png?size=64`
    : `${CDN}/embed/avatars/${Number((BigInt(user.id) >> 22n) % 6n)}.png`;

  const mine = guilds
    .filter((g) => g.owner || (BigInt(g.permissions) & CAN_INVITE) !== 0n)
    .sort((a, b) => a.name.localeCompare(b.name));
  if (mine.length) $('lead').textContent = 'Choose a server below and IX will move in.';
  const others = guilds.length - mine.length;
  const rest = others === 1 ? '1 more server' : `${others} more servers`;
  $('servers-text').textContent = [
    mine.length ? 'You can add IX to these.' : 'You do not manage any servers yet. Create one in Discord, then reload this page.',
    others ? `You are in ${rest}, where someone who manages it has to add IX.` : '',
  ].join(' ').trim();
  $('server-list').replaceChildren(...mine.map(serverRow));
}

function serverRow(guild) {
  const row = el('li');
  const initials = () => el('span', [...guild.name.trim()][0]?.toUpperCase() ?? '?', { className: 'badge', ariaHidden: 'true' });
  if (guild.icon) {
    const picture = el('img', undefined, { className: 'badge', alt: '', src: `${CDN}/icons/${guild.id}/${guild.icon}.png?size=64` });
    picture.onerror = () => picture.replaceWith(initials());
    row.append(picture);
  } else row.append(initials());

  const invite = new URL(`${DISCORD}/oauth2/authorize`);
  invite.search = new URLSearchParams({
    client_id: CLIENT_ID, scope: 'bot applications.commands', permissions: PERMISSIONS,
    guild_id: guild.id, disable_guild_select: 'true',
  });
  const link = el('a', 'Add IX', { className: 'button', href: invite.href, target: '_blank', rel: 'noopener' });
  link.setAttribute('aria-label', `Add IX to ${guild.name}`);
  row.append(el('b', guild.name), link);
  return row;
}

/** Picks up the key when an admin opens the link from /ix-admin. */
function finishAdminLink() {
  const kept = keepLink(location.hash);
  if (kept === null) return;
  history.replaceState(null, '', HOME); // Keep the key out of the address bar and the history.
  if (!kept) toast('That admin link is not complete. Open it from Discord again.', true);
  else if (!savedLogin()) $('lead').textContent = 'Your admin controls are ready. Log in with Discord to open them.';
}

async function start() {
  finishAdminLink();
  finishLogin();
  const login = savedLogin();
  if (!login) return;
  $('login').disabled = true;
  $('login').textContent = 'Logging in…';
  try {
    const [user, guilds] = await Promise.all([ask('/users/@me', login.token), ask('/users/@me/guilds', login.token)]);
    show(user, guilds);
    const link = savedLink();
    if (!openAdmin(user) && link) toast('These admin controls belong to another Discord account.', true);
  } catch (error) {
    if (error.expired) logOut();
    toast(error.message, true);
  } finally {
    $('login').disabled = false;
    $('login').textContent = 'Log in with Discord';
  }
}

// ---- The pets ---------------------------------------------------------------

const pets = [...document.querySelectorAll('canvas[data-sprite]')];
let beat = 0;
function paint() {
  pets.forEach((canvas, i) => drawPet(canvas, { sprite: canvas.dataset.sprite, asleep: 'asleep' in canvas.dataset }, beat + i));
  paintPet(beat);
}

paint();
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  setInterval(() => {
    if (document.hidden) return;
    beat += 1;
    paint();
  }, 500);
}

$('login').onclick = logIn;
$('logout').onclick = logOut;
start();
// An admin link opened in a tab that already shows this page only changes the part after #.
window.addEventListener('hashchange', () => { if (location.hash.startsWith('#admin=')) start(); });
