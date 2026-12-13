// The wellness pill's clock and storage (core/wellness.ts holds the rules):
// every 20 s it asks which reminders are due; a due one badges the pill,
// plays a sound and opens the island on the card. What was drunk today and
// when each reminder is next due is kept between launches.

import { State } from "../core/state";
import { Sound } from "../core/sound";
import { isMuted } from "../core/mute";
import {
  DEFAULT_WELLNESS, REMINDERS, WELLNESS_ID, complete, dueNow, freshState, holdQuiet, intervalMin, raise, rollDay, snooze,
  undoGlass, type Reminder, type WellnessConfig, type WellnessState,
} from "../core/wellness";
import { WELLNESS_CONFIG_KEY, WELLNESS_STORE_KEY, loadWellnessConfig } from "../core/wellness-store";

const STORE_KEY = WELLNESS_STORE_KEY;
const CHECK_EVERY_MS = 20_000;

export interface WellnessHost {
  /** Opens the island on this view; pinned, it stays until something closes it. */
  alert(view: "reminder"): void;
  /** Folds the island once nothing waits any more. */
  close(): void;
}

let host: WellnessHost | null = null;

export const Wellness: { cfg: WellnessConfig; state: WellnessState } = {
  cfg: { ...DEFAULT_WELLNESS },
  state: freshState(Date.now()),
};

function load() {
  Wellness.cfg = loadWellnessConfig();
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw) as { state?: WellnessState };
    const s = saved.state;
    if (s && typeof s.glasses === "number" && s.next && s.pending) {
      Wellness.state = rollDay({ ...freshState(Date.now(), Wellness.cfg), ...s }, Date.now());
    }
  } catch {
    /* a damaged store starts the day again */
  }
}

function save() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ state: Wellness.state }));
  } catch {
    /* storage is a nicety */
  }
}

function paintBadge() {
  const waiting = REMINDERS.some((k) => Wellness.state.pending[k]);
  State.wellnessPending = waiting;
  const task = State.tasks.find((x) => x.id === WELLNESS_ID);
  if (task && (task.pillBadge === "approval") !== waiting) State.setPillBadge(WELLNESS_ID, waiting ? "approval" : null);
}

function update(next: WellnessState) {
  Wellness.state = next;
  save();
  paintBadge();
  State.notify();
  // The last waiting reminder was answered: the island has nothing more to say.
  if (!State.wellnessPending && State.view === "reminder" && State.mode === "expanded") host?.close();
}

/** A click on "Bebi" / "Levantei" / "Feito". */
export function completeReminder(kind: Reminder) {
  update(complete(Wellness.state, kind, Wellness.cfg, Date.now()));
}

/** A click on "Depois". */
export function snoozeReminder(kind: Reminder) {
  update(snooze(Wellness.state, kind, Wellness.cfg, Date.now()));
}

export function removeGlass() {
  update(undoGlass(Wellness.state));
}

function tick() {
  if (!State.settings.activeIntegrations.includes(WELLNESS_ID)) return;
  const now = Date.now();
  let st = holdQuiet(rollDay(Wellness.state, now), Wellness.cfg, now);
  const due = dueNow(st, Wellness.cfg, now);
  for (const kind of due) st = raise(st, kind, Wellness.cfg, now);
  const changed = st !== Wellness.state;
  Wellness.state = st;
  if (changed) save();
  paintBadge();
  if (due.length > 0 && !State.paused && !isMuted(WELLNESS_ID)) {
    State.setFocus(WELLNESS_ID);
    Sound.play("finish");
    // Pinned: it does not fold until a button is clicked ("Feito", "Adiar").
    State.isPinned = true;
    host?.alert("reminder");
  }
}

export function registerWellness(island: WellnessHost) {
  host = island;
  load();
  // The settings window changed the times: a reminder whose interval changed
  // starts counting again from now, so the new time takes effect at once.
  window.addEventListener("storage", (e) => {
    if (e.key !== WELLNESS_CONFIG_KEY) return;
    const before = Wellness.cfg;
    Wellness.cfg = loadWellnessConfig();
    const now = Date.now();
    const next = { ...Wellness.state.next };
    for (const k of REMINDERS) {
      if (intervalMin(k, before) !== intervalMin(k, Wellness.cfg)) next[k] = now + intervalMin(k, Wellness.cfg) * 60_000;
    }
    update({ ...Wellness.state, next });
  });
  window.setInterval(tick, CHECK_EVERY_MS);
  // The badge needs the pill to exist: look again once the page is set up.
  window.setTimeout(tick, 3000);
  State.subscribe(() => paintBadge());
}
