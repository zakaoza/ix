// Logging in with Discord, and everything that IX does for you in your servers.
import { BOT } from './bot-key.js';
import { createAsker } from './link.js';
import { drawIcon } from './painter.js';
import { SIZE, SelfError, TEXTS, describeTraits, fromCode, toCode } from './self.js';
import { $, TEXT_ICONS, el, toast } from './ui.js';

const CLIENT_ID = '1582738647197949984'; // IX's public ID. It is part of every invite link.
const PERMISSIONS = '536890368'; // View Channels, Send Messages, Embed Links, Manage Webhooks
const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${CLIENT_ID}&scope=bot+applications.commands&permissions=${PERMISSIONS}`;
// Must match a redirect saved on the app's OAuth2 page in the Discord developer portal.
const HOME = location.origin + location.pathname.replace(/index\.html$/, '');

/* Logging in. Discord sends the visitor back here with a pass that only this browser tab keeps. */
function logIn() {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('ix-state', state);
  const url = new URL('https://discord.com/oauth2/authorize');
  // "none" skips Discord's question when it was answered before.
  url.search = new URLSearchParams({ client_id: CLIENT_ID, response_type: 'token', redirect_uri: HOME, scope: 'identify', state, prompt: 'none' });
  location.assign(url);
}
function finishLogin() {
  const reply = new URLSearchParams(location.hash.slice(1) || location.search);
  if (!reply.has('access_token') && !reply.has('error')) return false;
  history.replaceState(null, '', HOME); // Keep the pass out of the address bar and the history.
  const expected = sessionStorage.getItem('ix-state');
  sessionStorage.removeItem('ix-state');
  if (reply.get('error') === 'access_denied') toast('Login cancelled.');
  else if (!expected || reply.get('state') !== expected || !reply.has('access_token')) toast('That login did not work. Try again.', true);
  else {
    sessionStorage.setItem('ix-login', JSON.stringify({ token: reply.get('access_token'), expires: Date.now() + Number(reply.get('expires_in') || 0) * 1000 }));
    return true;
  }
  return false;
}
function savedLogin() {
  try {
    const login = JSON.parse(sessionStorage.getItem('ix-login'));
    return login?.expires > Date.now() ? login : null;
  } catch { return null; }
}

/** `design()` gives the self that is being made, `open(code)` puts one on the desk, and `tile(...)` draws one. */
export function createAccount({ design, open, tile }) {
  const ask = createAsker({ bot: BOT });
  let home = null; // Who is logged in, and the servers they share with IX
  let here = null; // The chosen server
  let busy = false;

  const nameOf = () => design().name.trim();
  function refresh() {
    $('send').textContent = nameOf() ? `Send ${nameOf()} to Discord` : 'Send to Discord';
  }

  function logOut() {
    sessionStorage.removeItem('ix-login');
    home = null;
    here = null;
    show();
  }

  /** Does one thing at a time, and says so when it does not work. */
  async function work(status, action) {
    if (busy) return;
    busy = true;
    $('link-state').textContent = status;
    show();
    try {
      await action();
      $('link-state').textContent = '';
    } catch (error) {
      if (!(error instanceof SelfError)) console.error(error);
      const message = error instanceof SelfError ? error.message : 'That did not work. Try again.';
      if (error.expired) logOut();
      $('link-state').textContent = message;
      toast(message, true);
    } finally {
      busy = false;
      show();
    }
  }
  const request = (action, args = {}) => {
    const login = savedLogin();
    if (!login) throw Object.assign(new SelfError('Your login has expired. Log in again.'), { expired: true });
    return ask(action, args, login.token);
  };
  async function change(action, args = {}) {
    const next = await request(action, { ...args, server: $('server').value });
    const { result } = next;
    await showServer(next);
    return result;
  }

  const load = () => work('Waking IX…', async () => {
    home = await request('home');
    $('server').replaceChildren(...home.servers.map(({ id, name }) => el('option', name, { value: id })));
    const last = localStorage.getItem('ix-server');
    if (home.servers.some((s) => s.id === last)) $('server').value = last;
    if (home.servers.length) await change('server');
  });

  function show() {
    const inside = Boolean(savedLogin());
    $('login').hidden = inside;
    $('logout').hidden = !inside;
    $('logout').textContent = home ? `Log out ${home.name}` : 'Log out';
    $('outside').hidden = inside;
    $('inside').hidden = !inside;
    $('retry').hidden = !inside || busy || Boolean(home && (here || !home.servers.length));
    $('nowhere').hidden = !home || home.servers.length > 0;
    $('at-home').hidden = !here;
    $('auto').hidden = !here;
    $('check').hidden = !here?.check;
    for (const button of document.querySelectorAll('#finish button, #auto button, #check button')) button.disabled = busy && !button.closest('details');
    refresh();
  }

  /** Puts the state of the chosen server on the page. */
  async function showServer(server) {
    here = server;
    localStorage.setItem('ix-server', server.id);
    const selves = [];
    for (const { id, code } of server.selves) selves.push({ id, code, self: await fromCode(code) });

    $('mine').replaceChildren(...selves.map(({ id, code, self }) => {
      const item = tile(self, 'Change it', () => open(code));
      const drop = el('button', '×', { type: 'button', className: 'drop' });
      drop.setAttribute('aria-label', `Remove ${self.name} from ${server.name}`);
      let sure = false;
      drop.addEventListener('click', () => {
        if (!sure) {
          sure = true;
          drop.classList.add('sure');
          drop.textContent = 'Remove?';
          return;
        }
        work('Removing…', async () => { await change('remove', { self: id }); toast(`${self.name} flew away.`); });
      });
      drop.addEventListener('blur', () => { sure = false; drop.classList.remove('sure'); drop.textContent = '×'; });
      item.append(drop);
      return item;
    }));
    $('mine-title').textContent = selves.length ? `Yours in ${server.name}` : `You have nobody in ${server.name} yet`;
    $('pending').hidden = !server.waiting;

    // Auto reply
    const { answer } = server;
    $('auto-title').textContent = `Auto reply in ${server.name}`;
    $('auto-first').hidden = selves.length > 0;
    $('auto-form').hidden = !selves.length;
    $('auto-on').checked = Boolean(answer);
    $('auto-self').replaceChildren(...selves.map(({ id, self }) => el('option', self.name, { value: id })));
    if (answer) $('auto-self').value = answer.self;
    const chosen = selves.find(({ id }) => id === $('auto-self').value)?.self;
    $('auto-say').value = answer?.say ?? (chosen?.answers || 'Yes?');
    $('auto-names').value = answer ? answer.names : home.name;
    $('auto-away').checked = Boolean(answer?.away);
    $('auto-ai').checked = Boolean(answer?.ai);
    $('auto-ai').closest('label').hidden = !home.ai;
    $('auto-unread').hidden = home.canRead;
    showAuto();

    // For moderators
    if (server.check) {
      const self = await fromCode(server.check.code);
      drawIcon($('check-icon'), self.icon, self.aura);
      $('check-name').textContent = self.name;
      $('check-by').textContent = `By ${server.check.by}${server.check.change ? '. A change: the old one stays until you approve.' : ''}${server.check.count > 1 ? ` (${server.check.count} are waiting)` : ''}`;
      const facts = [...Object.entries(TEXTS).filter(([key]) => key !== 'name').map(([key, { label }]) => [label, self[key], TEXT_ICONS[key]]), ['Personality', describeTraits(self.traits).join(', '), 'sparkle']];
      $('check-facts').replaceChildren(...facts.filter(([, value]) => value).flatMap(([label, value, icon]) => {
        const term = el('dt', label);
        term.dataset.icon = icon;
        return [term, el('dd', value)];
      }));
    }
  }
  const showAuto = () => { $('auto-fields').hidden = !$('auto-on').checked; };

  $('invite').href = inviteUrl;
  $('login').addEventListener('click', logIn);
  $('login-here').addEventListener('click', logIn);
  $('logout').addEventListener('click', logOut);
  $('retry').addEventListener('click', load);
  $('server').addEventListener('change', () => work('Looking…', () => change('server')));
  $('send').addEventListener('click', () => work('Sending…', async () => {
    const name = nameOf();
    const { waits, changed } = await change('send', { code: await toCode(design()) });
    toast(waits ? `${name} is waiting for a moderator to look at the icon.` : changed ? `${name} has changed in ${here.name}.` : `${name} is alive in ${here.name}!`);
  }));
  $('auto-on').addEventListener('change', showAuto);
  $('auto-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const on = $('auto-on').checked;
    work('Saving…', async () => {
      await change('answer', {
        on, self: $('auto-self').value, say: $('auto-say').value, names: $('auto-names').value, away: $('auto-away').checked, ai: $('auto-ai').checked,
      });
      toast(on ? 'Saved. It answers for you now.' : 'Saved. It no longer answers for you.');
    });
  });
  for (const [id, approved] of [['approve', true], ['reject', false]]) {
    $(id).addEventListener('click', () => work('Saving…', async () => {
      await change('decide', { id: here.check.id, approved });
      toast(approved ? 'Approved. It is alive now.' : 'Rejected. Its maker gets a message.');
    }));
  }

  const cameBack = finishLogin();
  show();
  if (savedLogin()) {
    load();
    if (cameBack) $('finish').scrollIntoView();
  }
  return { refresh };
}
