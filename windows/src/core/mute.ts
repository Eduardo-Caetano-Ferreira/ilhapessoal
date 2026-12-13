// Silencing one tab (pill) without silencing the others. A muted pill makes no
// sound and does not open the island by itself; its badge still shows, and a
// permission or question from an agent still comes up (silently), because an
// agent is waiting on the answer.
//
// Kept in the browser storage the island and the settings window share.

import { Sound, type SoundName } from "./sound";

export const MUTED_KEY = "coucou.muted.v1";

/** The list with `id` added, or removed when it was there. */
export function toggleIn(list: readonly string[], id: string): string[] {
  return list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

let cache: Set<string> | null = null;
const listeners = new Set<() => void>();

function read(): Set<string> {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(MUTED_KEY) ?? "[]");
    cache = new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);
  } catch {
    cache = new Set();
  }
  return cache;
}

export function isMuted(id: string | null | undefined): boolean {
  return id != null && read().has(id);
}

export function toggleMuted(id: string): boolean {
  const next = toggleIn([...read()], id);
  cache = new Set(next);
  try {
    localStorage.setItem(MUTED_KEY, JSON.stringify(next));
  } catch {
    /* storage is a nicety */
  }
  for (const f of listeners) f();
  return cache.has(id);
}

/** Called when the muted set changes, here or in the other window. */
export function onMutedChange(f: () => void): void {
  listeners.add(f);
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (e) => {
    if (e.key !== MUTED_KEY) return;
    cache = null;
    for (const f of listeners) f();
  });
}

/** A sound that belongs to a pill: silent when that pill is muted. */
export function playFor(pill: string | null | undefined, name: SoundName): void {
  if (!isMuted(pill)) Sound.play(name);
}
