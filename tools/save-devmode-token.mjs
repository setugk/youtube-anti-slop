// Copy the TV's Developer Mode session token to ~/.youtube-anti-slop/, where
// the build picks it up. Never prints the token.
//   node tools/save-devmode-token.mjs [device]
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, normalize } from 'node:path';

const device = process.argv[2] ?? 'tv';
if (!/^[\w.-]+$/.test(device)) throw new Error('Bad device name');
const run = spawnSync(
  `${normalize('./node_modules/.bin/ares-novacom')} -d ${device} --run "cat /var/luna/preferences/devmode_enabled"`,
  { encoding: 'utf8', shell: true }
);

const token = /\b[0-9a-f]{64}\b/i.exec(run.stdout ?? '')?.[0];
if (!token) {
  console.error(
    `No token found on "${device}". Check that the TV is on, Developer Mode is enabled and the device is paired.`
  );
  process.exit(1);
}

const dir = join(homedir(), '.youtube-anti-slop');
const file = join(dir, 'devmode-token');
mkdirSync(dir, { recursive: true, mode: 0o700 });
writeFileSync(file, token, { mode: 0o600 });
chmodSync(file, 0o600);
console.log(`Saved to ${file}`);
