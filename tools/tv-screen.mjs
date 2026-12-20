// Drive and inspect the app on the TV through the Chrome DevTools Protocol.
//
// Start the inspector first (it prints a localhost port):
//   ./node_modules/.bin/ares-inspect -d tv youtube.leanback.v4
// Then:
//   node tools/tv-screen.mjs <port> eval "<js expression>"
//   node tools/tv-screen.mjs <port> shot <out.png>
//   node tools/tv-screen.mjs <port> key Enter|Left|Up|Right|Down|Red|Yellow|Back
//
// Screenshots cannot capture the video layer: it shows as white.

import { writeFileSync } from 'node:fs';

const [port, cmd, arg = ''] = process.argv.slice(2);

const res = await fetch(`http://localhost:${port}/json`);
const pages = /** @type {{ type: string, webSocketDebuggerUrl: string }[]} */ (
  await res.json()
);
const page = pages.find((p) => p.type === 'page');
if (!page) throw new Error('No debuggable page found');

const sock = new WebSocket(page.webSocketDebuggerUrl);
let nextId = 0;

/**
 * @param {string} method
 * @param {Record<string, unknown>} [params]
 * @returns {Promise<any>}
 */
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++nextId;
    /** @param {MessageEvent} ev */
    const onMessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== id) return;
      sock.removeEventListener('message', onMessage);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    };
    sock.addEventListener('message', onMessage);
    sock.send(JSON.stringify({ id, method, params }));
  });
}

const KEYS = { Enter: 13, Left: 37, Up: 38, Right: 39, Down: 40, Red: 403, Yellow: 405, Back: 461 };

sock.addEventListener('open', async () => {
  try {
    if (cmd === 'eval') {
      const r = await send('Runtime.evaluate', {
        expression: arg,
        returnByValue: true,
        awaitPromise: true
      });
      console.log(JSON.stringify(r.result.value ?? r.result, null, 1));
    } else if (cmd === 'shot') {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(arg, Buffer.from(r.data, 'base64'));
      console.log('saved', arg);
    } else if (cmd === 'key') {
      const code = KEYS[/** @type {keyof typeof KEYS} */ (arg)];
      if (!code) throw new Error(`Unknown key ${arg}`);
      /** @type {Record<string, string>} */
      const special = {
        Enter: 'Enter',
        Red: 'ColorF0Red',
        Yellow: 'ColorF2Yellow',
        Back: 'GoBack'
      };
      const name = special[arg] ?? `Arrow${arg}`;
      const base = {
        windowsVirtualKeyCode: code,
        nativeVirtualKeyCode: code,
        key: name,
        code: name
      };
      await send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...base });
      await send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
      console.log('sent', arg);
    } else {
      throw new Error('Usage: tv-screen.mjs <port> eval|shot|key <arg>');
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
  sock.close();
  setTimeout(() => process.exit(), 100);
});
