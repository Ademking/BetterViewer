/**
 * Gallery preloading: fetches nearby (or every) image in the background so
 * the browser's HTTP cache is warm when the reader switches to it.
 *
 * Only http(s) URLs are warmed. Requests are session-scoped, deduplicated
 * (warmed / failed / inflight) and capped at two at a time. Responses are
 * discarded without decoding: the app keeps no image cache of its own.
 */
import type { GalleryPreloadMode } from "@/state/settings";

const MAX_CONCURRENT = 2;

/** Images already fetched (or opened) this gallery session. */
const warmed = new Set<string>();
/** Images that failed; not retried until the gallery is reopened. */
const failed = new Set<string>();
/** Images waiting in the queue. */
const queued = new Set<string>();
/** Images being fetched now, with the controller used to cancel them. */
const controllers = new Map<string, AbortController>();

let queue: string[] = [];
let running = 0;
let generation = 0;
let allStarted = false;

const supported = (src: string) => /^https?:/i.test(src);

async function fetchIntoCache(src: string, signal: AbortSignal) {
  const res = await fetch(src, { credentials: "include", signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  // Read the whole body so the browser can keep the response in its HTTP cache.
  await res.blob();
}

function pump() {
  while (running < MAX_CONCURRENT && queue.length) {
    const src = queue.shift()!;
    queued.delete(src);
    if (!supported(src) || warmed.has(src) || failed.has(src) || controllers.has(src)) continue;

    const gen = generation;
    const ctrl = new AbortController();
    controllers.set(src, ctrl);
    running++;
    fetchIntoCache(src, ctrl.signal)
      .then(
        () => {
          if (gen === generation) warmed.add(src);
        },
        (err: unknown) => {
          if (gen === generation && (err as Error)?.name !== "AbortError") failed.add(src);
        }
      )
      .finally(() => {
        running = Math.max(0, running - 1);
        if (controllers.get(src) === ctrl) controllers.delete(src);
        pump();
      });
  }
}

function enqueue(src: string) {
  if (!supported(src) || warmed.has(src) || failed.has(src) || controllers.has(src) || queued.has(src)) return;
  queued.add(src);
  queue.push(src);
}

function abortPending() {
  generation++;
  queue = [];
  queued.clear();
  for (const ctrl of controllers.values()) ctrl.abort();
  controllers.clear();
}

function itemsAround(items: { src: string }[], index: number, count: number) {
  const n = Math.min(20, Math.max(1, Math.floor(count)));
  const out: string[] = [];
  for (let d = 1; d <= n; d++) {
    if (index + d < items.length) out.push(items[index + d].src);
    if (index - d >= 0) out.push(items[index - d].src);
  }
  return out;
}

function preloadNearby(items: { src: string }[], index: number, count: number) {
  // A new window replaces the old pending one; finished requests stay warmed.
  queue = [];
  queued.clear();
  for (const src of itemsAround(items, index, count)) enqueue(src);
  pump();
}

function startAll(items: { src: string }[], index: number) {
  if (allStarted) return;
  allStarted = true;
  queue = [];
  queued.clear();
  items.forEach((item, i) => {
    if (i !== index) enqueue(item.src);
  });
  pump();
}

/** Mark an image as opened through the main viewer: no need to preload it. */
export function markLoaded(src: string) {
  if (!supported(src)) return;
  warmed.add(src);
  if (queued.has(src)) {
    queued.delete(src);
    queue = queue.filter((s) => s !== src);
  }
  controllers.get(src)?.abort();
}

/** Start, update or stop preloading for the current settings and image. */
export function applyGalleryPreload(
  items: { src: string }[],
  index: number,
  mode: GalleryPreloadMode,
  count: number,
  reset = false
) {
  if (reset) resetPreload();
  if (mode === "off") {
    cancelPending();
    return;
  }
  if (!items.length || index < 0) return;
  if (mode === "all") startAll(items, index);
  else preloadNearby(items, index, count);
}

/** Stop pending and in-flight requests, keeping what was already warmed. */
export function cancelPending() {
  abortPending();
  allStarted = false;
}

/** Forget everything: used when the gallery is closed or gets a new list. */
export function resetPreload() {
  abortPending();
  warmed.clear();
  failed.clear();
  allStarted = false;
}
