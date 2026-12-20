import './watch-time.css';
import { configRead } from './config';

/**
 * YouTube Anti-slop: tell the viewer how long they have watched today.
 *
 * Counts only seconds a video is playing; resets at midnight (TV clock).
 * Nothing shows during the first hour. After that, a box shows the total for
 * 10 seconds when a new video opens (at most once every 5 minutes, so Shorts
 * don't trigger it on every swipe) and after every 20 minutes of watching.
 */

const STORE_KEY = 'yas-watch-time';
const QUIET_FIRST_S = 60 * 60;
const REPEAT_EVERY_S = 20 * 60;
const NEW_VIDEO_GAP_MS = 5 * 60 * 1000;
const SHOW_MS = 10 * 1000;
const NEW_VIDEO_DELAY_MS = 2 * 1000;
const SAVE_EVERY_S = 15;

interface WatchState {
  day: string;
  seconds: number;
  // Watched seconds at the last showing, to time the next 20-minute one.
  shownAtSeconds: number;
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function load(): WatchState {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    if (s && s.day === today()) return s as WatchState;
  } catch {
    // Start fresh.
  }
  return { day: today(), seconds: 0, shownAtSeconds: 0 };
}

let state = load();
let unsaved = 0;
let lastShownAt = 0;
let lastVideoId: string | null = null;

function save() {
  unsaved = 0;
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable: keep counting in memory.
  }
}

export function formatWatched(seconds: number): string {
  const totalMin = Math.floor(seconds / 60);
  return `YouTube watched today: ${Math.floor(totalMin / 60)}h ${totalMin % 60}m`;
}

function currentVideoId(): string | null {
  const m = /^#\/watch\?(?:.*&)?v=([^&]+)/.exec(location.hash);
  return m ? (m[1] ?? null) : null;
}

function isPlaying(): boolean {
  if (document.hidden || !currentVideoId()) return false;
  const v = document.querySelector('video');
  return !!v && !v.paused && !v.ended && v.readyState >= 3;
}

let box: HTMLDivElement | null = null;
let hideTimer: number | undefined;

function placeBox() {
  if (!box) return;
  const bannerUp = !!document.querySelector('.yas-ai-banner--visible');
  box.classList.toggle('yas-watch-time--above-banner', bannerUp);
}

function show() {
  if (!box) {
    box = document.createElement('div');
    box.className = 'yas-watch-time';
    document.body.appendChild(box);
  }
  box.textContent = formatWatched(state.seconds);
  placeBox();
  box.classList.add('yas-watch-time--visible');
  lastShownAt = Date.now();
  state.shownAtSeconds = state.seconds;
  save();
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    box?.classList.remove('yas-watch-time--visible');
  }, SHOW_MS);
}

function enabled() {
  return configRead('enableWatchTimer') && state.seconds >= QUIET_FIRST_S;
}

function tick() {
  if (state.day !== today()) {
    state = { day: today(), seconds: 0, shownAtSeconds: 0 };
    save();
  }
  if (box) placeBox();
  if (!isPlaying()) return;

  state.seconds += 1;
  if (++unsaved >= SAVE_EVERY_S) save();

  if (
    enabled() &&
    state.seconds - Math.max(state.shownAtSeconds, QUIET_FIRST_S) >=
      REPEAT_EVERY_S
  ) {
    show();
  }
}

window.setInterval(tick, 1000);

window.addEventListener('hashchange', () => {
  const id = currentVideoId();
  if (!id || id === lastVideoId) return;
  lastVideoId = id;
  if (!enabled() || Date.now() - lastShownAt < NEW_VIDEO_GAP_MS) return;
  // Let the AI banner decide first, so the box lands above it if needed.
  window.setTimeout(() => {
    if (currentVideoId() === id) show();
  }, NEW_VIDEO_DELAY_MS);
});

window.addEventListener('beforeunload', save);
document.addEventListener('visibilitychange', save);
