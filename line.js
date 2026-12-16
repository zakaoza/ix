// The private line between this website and IX.
//
// /ix-admin in Discord gives each admin their own link with a key. A command is signed with that key and left
// in a hidden Discord channel. IX does it, writes a signed answer into the same message, and the
// message is deleted. Nothing secret is in this file: the key only lives in that admin's browser.
const API = 'https://discord.com/api/v10';
const KEEP = 'ix-admin';
const PATIENCE = 15_000;

const bytes = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const base64 = (data) => btoa(Array.from(new Uint8Array(data), (n) => String.fromCharCode(n)).join(''))
  .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const pack = (value) => base64(new TextEncoder().encode(JSON.stringify(value)));
const unpack = (text) => JSON.parse(new TextDecoder().decode(bytes(text)));
const wait = (time) => new Promise((resolve) => { setTimeout(resolve, time); });

/** Keeps the key when the visitor arrives through an admin link. Returns true, false or null (no link). */
export function keepLink(hash) {
  const text = new URLSearchParams(hash.slice(1)).get('admin');
  if (!text) return null;
  try {
    const { w, t, k, o, b } = unpack(text);
    const right = /^\d{17,20}$/.test(w) && /^[\w-]{20,100}$/.test(t) && /^[\w-]{43}$/.test(k) && /^\d{17,20}$/.test(o) && /^\d{17,20}$/.test(b);
    if (!right) return false;
    localStorage.setItem(KEEP, JSON.stringify({ w, t, k, o, b }));
    return true;
  } catch {
    return false;
  }
}

export function savedLink() {
  try {
    return JSON.parse(localStorage.getItem(KEEP));
  } catch {
    return null;
  }
}

export const forgetLink = () => localStorage.removeItem(KEEP);

async function discord(path, options) {
  for (;;) {
    let reply;
    try {
      reply = await fetch(API + path, options);
    } catch {
      throw new Error('Discord could not be reached. Check your connection.');
    }
    if (reply.status === 429) {
      const { retry_after: seconds = 1 } = await reply.json().catch(() => ({}));
      if (seconds > 10) throw new Error('Discord asks you to slow down. Try again in a minute.');
      await wait(seconds * 1000 + 100);
    } else if (reply.status === 401 || reply.status === 404) {
      throw Object.assign(new Error('This admin link is switched off. You can get a new one in Discord.'), { dead: true });
    } else if (!reply.ok) throw new Error('Discord had a problem. Try again in a moment.');
    else return reply.status === 204 ? null : reply.json();
  }
}

export function openLine(link) {
  const path = `/webhooks/${link.w}/${link.t}`;
  const key = crypto.subtle.importKey('raw', bytes(link.k), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  let queue = Promise.resolve();

  async function send(command) {
    const n = base64(crypto.getRandomValues(new Uint8Array(16)));
    const body = pack({ ...command, n, t: Date.now() });
    const signature = base64(await crypto.subtle.sign('HMAC', await key, new TextEncoder().encode(`q.${body}`)));
    const message = await discord(`${path}?wait=true`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      // Discord only lets a bot read messages that mention it.
      body: JSON.stringify({
        content: `<@${link.b}>`, allowed_mentions: { users: [link.b] }, embeds: [{ description: `q.${signature}.${body}` }],
      }),
    });

    try {
      const end = Date.now() + PATIENCE;
      while (Date.now() < end) {
        await wait(600);
        const { embeds } = await discord(`${path}/messages/${message.id}`);
        const [kind, proof, answer] = embeds.map((e) => e.description ?? '').join('').split('.');
        if (kind !== 'r') continue;
        const real = await crypto.subtle.verify('HMAC', await key, bytes(proof), new TextEncoder().encode(`r.${n}.${answer}`));
        if (!real) throw new Error('That answer did not come from IX, so it was ignored.');
        return unpack(answer);
      }
      throw Object.assign(new Error('IX is not answering. Is it running on your PC?'), { asleep: true });
    } finally {
      discord(`${path}/messages/${message.id}`, { method: 'DELETE' }).catch(() => {});
    }
  }

  /** Commands go one at a time, in order. */
  return (command) => {
    const result = queue.then(() => send(command));
    queue = result.catch(() => {});
    return result;
  };
}
