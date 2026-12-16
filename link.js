// How the website and IX reach each other. The website and the bot both use this file.
//
// Neither of them can be called directly: the website has no server, and IX runs on a PC at home. So both of them
// connect to a free public relay (MQTT over WebSocket) and leave messages for each other there. Anybody can listen in on
// such a relay, so every message is locked: the website knows IX's public key, and makes a fresh key of its own for
// every visit. Only IX can open a question, and only the browser that asked can open the answer.
import { SelfError } from './self.js';

export const RELAYS = ['wss://broker.emqx.io:8084/mqtt', 'wss://broker.hivemq.com:8884/mqtt'];
export const KEY_SIZE = 65;
const IV_SIZE = 12;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const LARGEST = 200_000;

const { subtle } = crypto;
const utf8 = new TextEncoder();
export const toText = (bytes) => btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
export const toBytes = (text) => Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
export const join = (...parts) => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
};
export const newId = () => toText(crypto.getRandomValues(new Uint8Array(16)));

/* Locking */
export const newKeys = (keep = false) => subtle.generateKey(CURVE, keep, ['deriveBits']);
export const rawKey = async ({ publicKey }) => new Uint8Array(await subtle.exportKey('raw', publicKey));

/** The two keys that IX and one browser share: one for questions, one for answers. */
export async function sharedKeys(privateKey, theirRaw, botRaw, visitorRaw) {
  const theirs = await subtle.importKey('raw', theirRaw, CURVE, false, []);
  const secret = await subtle.importKey('raw', await subtle.deriveBits({ name: 'ECDH', public: theirs }, privateKey, 256), 'HKDF', false, ['deriveKey']);
  const make = (use) => subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: join(botRaw, visitorRaw), info: utf8.encode(`ix-selves-1 ${use}`) },
    secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
  return { question: await make('question'), answer: await make('answer') };
}
export async function lock(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(IV_SIZE));
  return join(iv, new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, utf8.encode(JSON.stringify(value)))));
}
export async function unlock(key, bytes) {
  const plain = await subtle.decrypt({ name: 'AES-GCM', iv: bytes.subarray(0, IV_SIZE) }, key, bytes.subarray(IV_SIZE));
  return JSON.parse(new TextDecoder().decode(plain));
}
/** Where the answers for one browser are left. */
export async function answerTopic(topic, visitorRaw) {
  return `${topic}/to/${toText(new Uint8Array(await subtle.digest('SHA-256', visitorRaw)).subarray(0, 16))}`;
}

/* The relay: just enough MQTT 3.1.1 to send and receive */
const field = (text) => { const bytes = utf8.encode(text); return join([bytes.length >> 8, bytes.length & 255], bytes); };
function packet(type, ...parts) {
  const body = join(...parts);
  const length = [];
  let rest = body.length;
  do { length.push((rest % 128) | (rest > 127 ? 128 : 0)); rest = Math.floor(rest / 128); } while (rest);
  return join([type], length, body);
}
/** Takes whole packets out of what came in. Returns what is left over. */
function unpack(bytes, found) {
  let rest = bytes;
  for (;;) {
    let length = 0;
    let at = 1;
    let byte;
    do {
      if (at >= rest.length) return rest;
      byte = rest[at];
      length += (byte & 127) * 128 ** (at - 1);
      at += 1;
    } while (byte & 128 && at < 5);
    if (length > LARGEST) throw new Error('A message from the relay is too big.');
    if (rest.length < at + length) return rest;
    found(rest[0], rest.subarray(at, at + length));
    rest = rest.subarray(at + length);
  }
}

/** Connects to a relay and listens to one topic. `closed` settles when the connection is gone. */
export function connect({ url, topic, onMessage, patience = 10_000 }) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, ['mqtt']);
    socket.binaryType = 'arraybuffer';
    let over;
    const closed = new Promise((done) => { over = done; });
    let rest = new Uint8Array();
    let heard = Date.now();
    let pulse;
    const giveUp = setTimeout(() => stop(new Error('The relay did not answer in time.')), patience);
    function stop(error = new Error('The relay closed the connection.')) {
      clearTimeout(giveUp);
      clearInterval(pulse);
      try { socket.close(); } catch { /* It never opened. */ }
      reject(error); // Does nothing when it was connected already.
      over();
    }
    const line = {
      closed,
      close: () => stop(),
      publish(to, bytes) {
        if (socket.readyState !== WebSocket.OPEN) throw new Error('The relay is not connected.');
        socket.send(packet(0x30, field(to), bytes));
      },
    };
    socket.onopen = () => socket.send(packet(0x10, field('MQTT'), [4, 2, 0, 60], field(`ix${newId().replace(/[-_]/g, '').slice(0, 18)}`)));
    socket.onerror = () => stop(new Error('The relay could not be reached.'));
    socket.onclose = () => stop();
    socket.onmessage = ({ data }) => {
      heard = Date.now();
      try {
        rest = unpack(join(rest, new Uint8Array(data)), (head, body) => {
          const type = head >> 4;
          if (type === 2) {
            if (body[1]) throw new Error('The relay refused the connection.');
            socket.send(packet(0x82, [0, 1], field(topic), [0]));
          } else if (type === 9) {
            if (body[2] > 2) throw new Error('The relay refused to listen.');
            clearTimeout(giveUp);
            pulse = setInterval(() => {
              if (Date.now() - heard > 70_000) stop();
              else if (socket.readyState === WebSocket.OPEN) socket.send(packet(0xc0));
            }, 25_000);
            resolve(line);
          } else if (type === 3) {
            const start = 2 + (body[0] << 8 | body[1]) + (head & 6 ? 2 : 0);
            onMessage(body.slice(start), line);
          }
        }).slice();
      } catch (error) { stop(error); }
    };
  });
}

/**
 * The website's side. `ask(action, args, token)` gives what IX answers.
 * `bot` is IX's topic and public key, from bot-key.js.
 */
export function createAsker({ bot, relays = RELAYS, patience = 15_000 }) {
  const botRaw = toBytes(bot.key);
  let ready; // A promise of the line that is open now
  const open = async () => {
    const mine = await newKeys();
    const visitorRaw = await rawKey(mine);
    const keys = await sharedKeys(mine.privateKey, botRaw, botRaw, visitorRaw);
    const topic = await answerTopic(bot.topic, visitorRaw);
    const waiting = new Map();
    const onMessage = async (bytes) => {
      const answer = await unlock(keys.answer, bytes).catch(() => null); // Not from IX, so not for us.
      waiting.get(answer?.id)?.(answer);
    };
    const asking = async (line, question, wait) => {
      const id = newId();
      try {
        return await new Promise((resolve, reject) => {
          waiting.set(id, resolve);
          setTimeout(() => reject(new SelfError('IX did not answer. Reload the page to see if it worked.')), wait);
          lock(keys.question, { ...question, id }).then((locked) => line.publish(`${bot.topic}/ask`, join(visitorRaw, locked))).catch(reject);
        });
      } finally { waiting.delete(id); }
    };
    // The relay where IX answers first is the one to use. Its clock counts, because the one of a visitor may be wrong.
    const lines = [];
    let done = false;
    try {
      const { line, now } = await Promise.any(relays.map(async (url) => {
        const one = await connect({ url, topic, onMessage });
        if (done) one.close();
        lines.push(one);
        return { line: one, now: (await asking(one, { action: 'time' }, 8000)).value };
      }));
      done = true;
      const ahead = now - Date.now();
      for (const other of lines) if (other !== line) other.close();
      line.closed.then(() => { ready = null; });
      return (question) => asking(line, { ...question, at: Date.now() + ahead }, patience);
    } catch {
      done = true;
      for (const one of lines) one.close();
      throw new SelfError("IX is asleep. It only works while its owner's PC is on. Try again later.");
    }
  };
  return async function ask(action, args, token) {
    ready ??= open();
    const mine = ready;
    try {
      const answer = await (await mine)({ action, args, token });
      if (answer.error) throw Object.assign(new SelfError(answer.error), { expired: answer.expired });
      return answer.value;
    } catch (error) {
      if (!(error instanceof SelfError)) { ready = null; throw new SelfError('The connection to IX was lost. Try again.'); }
      if (await mine.then(() => false, () => true)) ready = null; // It never opened, so the next try starts over.
      throw error;
    }
  };
}
