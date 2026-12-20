import { showNotification } from './ui';

/**
 * YouTube Anti-slop: keep LG Developer Mode alive from inside the app.
 *
 * If the Developer Mode session (1000 hours max) lapses, the TV deletes this
 * app, and LG's own YouTube app is uninstalled. So every launch, and every
 * 12 hours while running, reset the session through LG's renewal endpoint.
 *
 * The token comes from ~/.youtube-anti-slop/devmode-token at build time and
 * never enters the repo.
 */

declare const __YAS_DEVMODE_TOKEN__: string;
declare const __YAS_HELPER_NAME__: string;

const TOKEN = __YAS_DEVMODE_TOKEN__;
const BASE = 'https://developer.lge.com/secure/';
export const DEVMODE_STATUS_KEY = 'yas-devmode-status';

const FIRST_RENEW_DELAY_MS = 30 * 1000;
const RENEW_EVERY_MS = 12 * 60 * 60 * 1000;
// Session is 1000 h. Warn once a week of it is left without a renewal.
const WARN_AFTER_MS = (1000 - 7 * 24) * 60 * 60 * 1000;

interface DevModeStatus {
  lastAttemptAt: number;
  lastSuccessAt: number | null;
  hoursLeft: number | null;
}

interface LgResponse {
  result?: string;
  errorMsg?: string;
}

function readStatus(): DevModeStatus | null {
  try {
    const raw = localStorage.getItem(DEVMODE_STATUS_KEY);
    return raw ? (JSON.parse(raw) as DevModeStatus) : null;
  } catch {
    return null;
  }
}

async function call(endpoint: string): Promise<LgResponse> {
  const res = await fetch(
    `${BASE}${endpoint}.dev?sessionToken=${encodeURIComponent(TOKEN)}`
  );
  return (await res.json()) as LgResponse;
}

function parseHours(msg: string | undefined): number | null {
  const match = /^(\d+):\d{2}:\d{2}$/.exec(msg ?? '');
  return match ? Number(match[1]) : null;
}

async function renew() {
  const previous = readStatus();
  const status: DevModeStatus = {
    lastAttemptAt: Date.now(),
    lastSuccessAt: previous?.lastSuccessAt ?? null,
    hoursLeft: previous?.hoursLeft ?? null
  };

  try {
    await call('ResetDevModeSession');
    const check = await call('CheckDevModeSession');
    const hoursLeft =
      check.result === 'success' ? parseHours(check.errorMsg) : null;
    if (hoursLeft !== null) {
      status.lastSuccessAt = Date.now();
      status.hoursLeft = hoursLeft;
    }
    console.info('[devmode-renew]', check);
  } catch (err) {
    console.warn('[devmode-renew] failed', err);
  }

  localStorage.setItem(DEVMODE_STATUS_KEY, JSON.stringify(status));

  const since = status.lastSuccessAt ?? previous?.lastAttemptAt ?? Date.now();
  if (Date.now() - since > WARN_AFTER_MS) {
    showNotification(
      `Please tell ${__YAS_HELPER_NAME__ || 'whoever set up this TV'}: the YouTube app needs renewing this week.`,
      15000,
      'red'
    );
  }
}

function renewIfDue() {
  const last = readStatus()?.lastAttemptAt ?? 0;
  if (Date.now() - last >= RENEW_EVERY_MS) void renew();
}

if (TOKEN) {
  setTimeout(() => {
    void renew();
    setInterval(renewIfDue, 60 * 60 * 1000);
  }, FIRST_RENEW_DELAY_MS);
  document.addEventListener('webOSRelaunch', renewIfDue, true);
} else {
  console.warn('[devmode-renew] no token baked in; renewal disabled');
}
