import './ai-label.css';
import { configRead, configAddChangeListener } from './config';

/**
 * YouTube Anti-slop: a large banner on AI-generated videos.
 *
 * Two sources:
 * 1. YouTube marks the video as made with AI. The TV client receives this in
 *    the watch-next response as a badge on the main video's
 *    videoMetadataRenderer. Labels are localized, so match the badge icon.
 * 2. Someone flagged the video's channel with the red button. Flagged
 *    channels also disappear from Home, Up Next, search and Shorts shelves.
 *
 * The banner stays full size for the whole video. The yellow button (press
 * twice) removes it from one video, for videos YouTube marks wrongly.
 */

const ICON_AI = 'INFO';
const ICON_AUTO_DUBBED = 'PERSON_RADAR_FILLED';
const MAX_REMEMBERED = 300;
const CONFIRM_WINDOW_MS = 8 * 1000;
const MESSAGE_MS = 4 * 1000;
const RED_KEY = 403;
const YELLOW_KEYS = [405, 170];
const FLAGGED_KEY = 'yas-flagged-channels';
const CLEARED_KEY = 'yas-cleared-videos';
const MAX_CLEARED = 500;

interface Verdict {
  ai: boolean;
  autoDubbed: boolean;
  channelId: string | null;
  channelName: string | null;
}

interface FlaggedChannel {
  name: string | null;
  flaggedAt: number;
}

type Reason = 'youtube' | 'flagged';

// Who looks after this TV, set at build time. Empty when not set.
declare const __YAS_HELPER_NAME__: string;

const BODY: Record<Reason, string> = {
  youtube:
    'YouTube says the sounds or visuals in this video\nwere made or changed with AI.',
  flagged: __YAS_HELPER_NAME__
    ? `${__YAS_HELPER_NAME__} flagged this channel\nfor posting AI-generated videos.`
    : 'This channel was flagged\nfor posting AI-generated videos.'
};

type AnyObj = Record<string, any>;

const verdicts = new Map<string, Verdict>();

// ---------------------------------------------------------------------------
// Flagged channels, kept on the TV.

function loadFlagged(): Record<string, FlaggedChannel> {
  try {
    const raw = localStorage.getItem(FLAGGED_KEY);
    return raw ? (JSON.parse(raw) as Record<string, FlaggedChannel>) : {};
  } catch {
    return {};
  }
}

const flagged = loadFlagged();

function flagChannel(channelId: string, name: string | null) {
  flagged[channelId] = { name, flaggedAt: Date.now() };
  localStorage.setItem(FLAGGED_KEY, JSON.stringify(flagged));
  console.info('[ai-label] flagged channel', channelId, name);
}

// ---------------------------------------------------------------------------
// Videos whose banner was removed with the yellow button, kept on the TV.

function loadCleared(): Record<string, number> {
  try {
    const raw = localStorage.getItem(CLEARED_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

const cleared = loadCleared();

function clearVideo(videoId: string) {
  cleared[videoId] = Date.now();
  const ids = Object.keys(cleared);
  if (ids.length > MAX_CLEARED) {
    ids.sort((a, b) => (cleared[a] ?? 0) - (cleared[b] ?? 0));
    for (const id of ids.slice(0, ids.length - MAX_CLEARED)) delete cleared[id];
  }
  localStorage.setItem(CLEARED_KEY, JSON.stringify(cleared));
  console.info('[ai-label] cleared video', videoId);
}

// ---------------------------------------------------------------------------
// Reading YouTube's responses.

function findVideoMetadata(r: AnyObj): AnyObj | null {
  const sections =
    r?.contents?.singleColumnWatchNextResults?.results?.results?.contents;
  if (!Array.isArray(sections)) return null;
  for (const section of sections) {
    const items = section?.itemSectionRenderer?.contents;
    if (!Array.isArray(items)) continue;
    for (const item of items) {
      if (item?.videoMetadataRenderer) return item.videoMetadataRenderer;
    }
  }
  return null;
}

function readText(t: AnyObj | undefined): string | null {
  if (!t) return null;
  if (typeof t.simpleText === 'string') return t.simpleText;
  if (Array.isArray(t.runs)) {
    return t.runs.map((run: AnyObj) => run?.text ?? '').join('') || null;
  }
  return null;
}

function inspectResponse(r: unknown) {
  if (!r || typeof r !== 'object') return;
  const resp = r as AnyObj;

  const videoId = resp.currentVideoEndpoint?.watchEndpoint?.videoId;
  if (typeof videoId !== 'string') return;

  const metadata = findVideoMetadata(resp);
  if (!metadata) return;

  const icons: string[] = (metadata.badges ?? []).map(
    (b: AnyObj) => b?.metadataBadgeRenderer?.icon?.iconType
  );
  const autoDubbed = icons.includes(ICON_AUTO_DUBBED);
  // Only the badge. The "How this was made" section also appears for
  // auto-dubbed videos, and signed-out responses omit the auto-dub badge, so
  // only its localized text would tell the two apart.
  const ai = icons.includes(ICON_AI);

  const owner = metadata.owner?.videoOwnerRenderer;
  // Collaborations ("X and 2 more") carry no channel link, only the uploader's
  // Subscribe button. Flag the uploader, and name only them.
  const linkedId = owner?.navigationEndpoint?.browseEndpoint?.browseId;
  const channelId =
    linkedId ?? owner?.subscribeButton?.subscribeButtonRenderer?.channelId;
  const channelName = linkedId
    ? readText(owner?.title)
    : (owner?.title?.runs?.[0]?.text ?? readText(owner?.title));

  if (verdicts.size >= MAX_REMEMBERED) {
    const oldest = verdicts.keys().next().value;
    if (oldest !== undefined) verdicts.delete(oldest);
  }
  verdicts.set(videoId, {
    ai,
    autoDubbed,
    channelId: typeof channelId === 'string' ? channelId : null,
    channelName
  });
  console.info('[ai-label]', videoId, { ai, autoDubbed, channelId });

  refresh();
}

// ---------------------------------------------------------------------------
// Hiding flagged channels: drop their thumbnails from every list (Home,
// Up Next, search, Shorts shelves) before YouTube renders it. Every TV tile
// carries its channel's browse ID.

const TILE_KEYS = [
  'tileRenderer',
  'lockupViewModel',
  'reelItemRenderer',
  'shortsLockupViewModel',
  'videoRenderer',
  'compactVideoRenderer',
  'gridVideoRenderer'
];

function findChannelId(o: unknown, depth = 0): string | null {
  if (!o || typeof o !== 'object' || depth > 30) return null;
  if (Array.isArray(o)) {
    for (const v of o) {
      const id = findChannelId(v, depth + 1);
      if (id) return id;
    }
    return null;
  }
  const obj = o as AnyObj;
  if (typeof obj.browseId === 'string' && obj.browseId.startsWith('UC')) {
    return obj.browseId;
  }
  for (const key in obj) {
    const id = findChannelId(obj[key], depth + 1);
    if (id) return id;
  }
  return null;
}

function isFlaggedTile(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  for (const key of TILE_KEYS) {
    const tile = (item as AnyObj)[key];
    if (!tile) continue;
    const id = findChannelId(tile);
    return id !== null && id in flagged;
  }
  return false;
}

function shelfItemCount(item: unknown): number {
  const items = (item as AnyObj)?.shelfRenderer?.content?.horizontalListRenderer
    ?.items;
  return Array.isArray(items) ? items.length : -1;
}

function hideFlagged(o: unknown, depth = 0): number {
  if (!o || typeof o !== 'object' || depth > 40) return 0;
  let removed = 0;

  if (Array.isArray(o)) {
    for (let i = o.length - 1; i >= 0; i--) {
      const item: unknown = o[i];
      if (isFlaggedTile(item)) {
        o.splice(i, 1);
        removed++;
        continue;
      }
      const before = shelfItemCount(item);
      removed += hideFlagged(item, depth + 1);
      // Drop a shelf only if we emptied it; YouTube may send empty shelves
      // on purpose and fill them later.
      if (before > 0 && shelfItemCount(item) === 0) o.splice(i, 1);
    }
    return removed;
  }

  const obj = o as AnyObj;
  for (const key in obj) removed += hideFlagged(obj[key], depth + 1);
  return removed;
}

const origParse = JSON.parse;
JSON.parse = function (this: unknown, ...args: Parameters<typeof JSON.parse>) {
  const r = origParse.apply(this, args);
  try {
    inspectResponse(r);
    if (configRead('hideFlaggedChannels') && Object.keys(flagged).length > 0) {
      const removed = hideFlagged(r);
      if (removed) console.info('[ai-label] hid flagged tiles:', removed);
    }
  } catch (err) {
    console.warn('[ai-label] inspect failed', err);
  }
  return r;
} as typeof JSON.parse;

// ---------------------------------------------------------------------------
// The banner.

function currentWatchVideoId(): string | null {
  const url = new URL(location.hash.substring(1), location.href);
  if (url.pathname !== '/watch') return null;
  return url.searchParams.get('v');
}

// Shorts opened from a Home shelf play in a Shorts page without changing the
// hash, and their watch-next data never reaches JSON.parse. Read the video ID
// from the player, and fetch the same watch-next data ourselves.
function shortsPageVideoId(): string | null {
  const page = document.querySelector('ytlr-shorts-page');
  if (!page) return null;
  const rect = page.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;
  const player = document.getElementById(
    'ytlr-player__player-container-player'
  ) as AnyObj | null;
  try {
    const id = player?.getVideoData?.()?.video_id;
    return typeof id === 'string' && id ? id : null;
  } catch {
    return null;
  }
}

function currentVideoId(): string | null {
  return currentWatchVideoId() ?? shortsPageVideoId();
}

const fetching = new Set<string>();

// Signed out on purpose: the AI mark and the channel don't depend on the
// account, and nothing should touch the viewer's history.
function fetchVerdict(videoId: string) {
  if (verdicts.has(videoId) || fetching.has(videoId)) return;
  const cfg = (window as AnyObj).ytcfg;
  const key = cfg?.get?.('INNERTUBE_API_KEY');
  const context = cfg?.get?.('INNERTUBE_CONTEXT');
  if (!key || !context) return;
  fetching.add(videoId);
  fetch(`/youtubei/v1/next?key=${key}&prettyPrint=false`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ context, videoId }),
    credentials: 'omit'
  })
    .then((res) => res.text())
    // The JSON.parse wrapper records the verdict and refreshes the banner.
    .then((text) => JSON.parse(text))
    .catch((err) => console.warn('[ai-label] fetch failed', videoId, err))
    .then(() => fetching.delete(videoId));
}

function reasonFor(videoId: string | null): Reason | null {
  const verdict = videoId ? verdicts.get(videoId) : undefined;
  if (!verdict || (videoId && cleared[videoId])) return null;
  if (verdict.ai) return 'youtube';
  if (verdict.channelId && flagged[verdict.channelId]) return 'flagged';
  return null;
}

let banner: HTMLDivElement | null = null;
let bannerBody: HTMLDivElement | null = null;

function getBanner(): HTMLDivElement {
  if (banner) return banner;

  banner = document.createElement('div');
  banner.className = 'yas-ai-banner';

  const title = document.createElement('div');
  title.className = 'yas-ai-banner__title';
  title.textContent = 'AI-GENERATED';

  bannerBody = document.createElement('div');
  bannerBody.className = 'yas-ai-banner__body';

  banner.appendChild(title);
  banner.appendChild(bannerBody);
  document.body.appendChild(banner);
  return banner;
}

function hideBanner() {
  banner?.classList.remove('yas-ai-banner--visible');
}

function showBanner(reason: Reason) {
  const el = getBanner();
  if (bannerBody) bannerBody.textContent = BODY[reason];
  el.classList.add('yas-ai-banner--visible');
}

function refresh() {
  const videoId = currentVideoId();
  const reason = configRead('enableAiLabel') ? reasonFor(videoId) : null;
  if (videoId && reason) showBanner(reason);
  else hideBanner();
}

// ---------------------------------------------------------------------------
// Red button: press once to ask, again to flag the channel.

let prompt: HTMLDivElement | null = null;
let promptTitle: HTMLDivElement | null = null;
let promptBody: HTMLDivElement | null = null;
let promptTimer: number | undefined;
let pendingClear: string | null = null;
let pendingChannel: {
  id: string;
  name: string | null;
  videoId: string;
} | null = null;

function showPrompt(
  title: string,
  body: string,
  ms: number,
  color: 'red' | 'yellow' = 'red'
) {
  if (!prompt) {
    prompt = document.createElement('div');
    prompt.className = 'yas-flag-prompt';
    promptTitle = document.createElement('div');
    promptTitle.className = 'yas-flag-prompt__title';
    promptBody = document.createElement('div');
    promptBody.className = 'yas-flag-prompt__body';
    prompt.appendChild(promptTitle);
    prompt.appendChild(promptBody);
    document.body.appendChild(prompt);
  }
  if (promptTitle) promptTitle.textContent = title;
  if (promptBody) promptBody.textContent = body;
  prompt.classList.toggle('yas-flag-prompt--yellow', color === 'yellow');
  prompt.classList.add('yas-flag-prompt--visible');

  clearTimeout(promptTimer);
  promptTimer = window.setTimeout(hidePrompt, ms);
}

function hidePrompt() {
  clearTimeout(promptTimer);
  pendingChannel = null;
  pendingClear = null;
  prompt?.classList.remove('yas-flag-prompt--visible');
}

function quoted(name: string | null) {
  return name ? `\u201C${name}\u201D` : 'this channel';
}

function handleRed() {
  const videoId = currentVideoId();
  if (!videoId) {
    showPrompt(
      'Open a video first',
      'Then press the red button to flag its channel.',
      MESSAGE_MS
    );
    return;
  }

  const verdict = verdicts.get(videoId);
  if (verdict && !verdict.channelId) {
    showPrompt(
      'Can\u2019t flag this video',
      'YouTube didn\u2019t say which channel posted it.',
      MESSAGE_MS
    );
    return;
  }
  if (!verdict?.channelId) {
    showPrompt(
      'Can\u2019t flag this video yet',
      'Wait a moment, then press the red button again.',
      MESSAGE_MS
    );
    return;
  }

  const { channelId, channelName } = verdict;

  if (flagged[channelId]) {
    showPrompt(
      `${quoted(channelName)} is already flagged`,
      'Its videos carry the AI banner.',
      MESSAGE_MS
    );
    return;
  }

  if (pendingChannel?.id === channelId && pendingChannel.videoId === videoId) {
    flagChannel(channelId, channelName);
    hidePrompt();
    showPrompt(
      `Flagged ${quoted(channelName)}`,
      'Its videos will now carry the AI banner.',
      MESSAGE_MS
    );
    refresh();
    return;
  }

  showPrompt(
    'To flag this video as AI-generated,\npress the red button again',
    '',
    CONFIRM_WINDOW_MS
  );
  pendingChannel = { id: channelId, name: channelName, videoId };
}

// ---------------------------------------------------------------------------
// Yellow button: press once to ask, again to remove the banner from this
// video only.

function handleYellow() {
  const videoId = currentVideoId();
  const reason = configRead('enableAiLabel') ? reasonFor(videoId) : null;
  if (!videoId || !reason) {
    showPrompt('This video has no AI banner', '', MESSAGE_MS, 'yellow');
    return;
  }

  if (pendingClear === videoId) {
    clearVideo(videoId);
    hidePrompt();
    showPrompt(
      'Removed the AI banner',
      'From this video only.',
      MESSAGE_MS,
      'yellow'
    );
    refresh();
    return;
  }

  hidePrompt();
  showPrompt(
    'To remove the AI banner from this video,\npress the yellow button again',
    '',
    CONFIRM_WINDOW_MS,
    'yellow'
  );
  pendingClear = videoId;
}

function isYellow(evt: KeyboardEvent) {
  return (
    YELLOW_KEYS.indexOf(evt.keyCode) !== -1 ||
    YELLOW_KEYS.indexOf(evt.charCode) !== -1
  );
}

const REPEAT_MS = 500;
let lastButton: 'red' | 'yellow' | null = null;
let lastButtonAt = 0;

function onKey(evt: KeyboardEvent) {
  const red = evt.keyCode === RED_KEY || evt.charCode === RED_KEY;
  const yellow = !red && isYellow(evt);
  if (!red && !yellow) return;
  evt.preventDefault();
  evt.stopPropagation();
  if (evt.type !== 'keydown') return;
  // webOS sends each colour press twice (yellow as 405, then 170), so a quick
  // repeat of the same button is one press.
  const button = red ? 'red' : 'yellow';
  const now = Date.now();
  if (button === lastButton && now - lastButtonAt < REPEAT_MS) return;
  lastButton = button;
  lastButtonAt = now;
  if (red) {
    pendingClear = null;
    handleRed();
  } else {
    pendingChannel = null;
    handleYellow();
  }
}

document.addEventListener('keydown', onKey, true);
document.addEventListener('keypress', onKey, true);
document.addEventListener('keyup', onKey, true);

function onVideoChange() {
  const videoId = currentVideoId();
  if (
    (pendingChannel && pendingChannel.videoId !== videoId) ||
    (pendingClear && pendingClear !== videoId)
  ) {
    hidePrompt();
  }
  if (videoId && !currentWatchVideoId()) fetchVerdict(videoId);
  refresh();
}

window.addEventListener('hashchange', onVideoChange);

// Swiping between Shorts changes neither the hash nor anything we listen to.
let lastVideoId: string | null = null;
window.setInterval(() => {
  const videoId = currentVideoId();
  if (videoId === lastVideoId) return;
  lastVideoId = videoId;
  onVideoChange();
}, 1000);
configAddChangeListener('enableAiLabel', refresh);
