// The Agenda pill's data: the Google Calendar events of the next two weeks,
// fetched every 15 minutes while the pill is on, and a reminder 10 minutes
// before an event (a badge, a sound, the island opens) unless the tab is muted.

import { State } from "../core/state";
import { Sound } from "../core/sound";
import { Bridge } from "../core/bridge";
import { isMuted } from "../core/mute";
import { AGENDA_ID, occurrences, parseIcs, startingSoon, type Occurrence } from "../core/agenda";

const EVERY_MS = 15 * 60_000;
const SOON_MIN = 10;
const DAY = 86_400_000;

export const Agenda: { events: Occurrence[]; state: "idle" | "loading" | "ok" | "setup" | "error"; detail: string; at: number } = {
  events: [],
  state: "idle",
  detail: "",
  at: 0,
};

export interface AgendaHost {
  alert(view: "overview"): void;
}

let host: AgendaHost | null = null;
let busy = false;
const alerted = new Set<string>();

function enabled(): boolean {
  return State.settings.activeIntegrations.includes(AGENDA_ID);
}

export async function refreshAgenda(force = false) {
  if (busy || !enabled()) return;
  if (!force && Agenda.state === "ok" && Date.now() - Agenda.at < EVERY_MS) return;
  busy = true;
  if (Agenda.state !== "ok") Agenda.state = "loading";
  State.notify();
  try {
    const res = await Bridge.agendaFetch();
    if (res.ok) {
      const now = Date.now();
      Agenda.events = occurrences(parseIcs(res.text), now - DAY, now + 14 * DAY);
      Agenda.state = "ok";
      Agenda.detail = "";
      Agenda.at = now;
    } else {
      Agenda.state = res.error.startsWith("Falta") ? "setup" : "error";
      Agenda.detail = res.error;
    }
  } catch (e) {
    Agenda.state = "error";
    Agenda.detail = String(e);
  } finally {
    busy = false;
    State.notify();
  }
}

function tick() {
  if (!enabled() || State.paused) return;
  const now = Date.now();
  void refreshAgenda();
  const soon = startingSoon(Agenda.events, now, SOON_MIN).filter((o) => !alerted.has(o.id));
  if (soon.length === 0) return;
  for (const o of soon) alerted.add(o.id);
  const task = State.tasks.find((x) => x.id === AGENDA_ID);
  if (task && State.focusId !== AGENDA_ID) State.setPillBadge(AGENDA_ID, "approval");
  if (!isMuted(AGENDA_ID)) {
    State.setFocus(AGENDA_ID);
    Sound.play("finish");
    host?.alert("overview");
  }
}

/** The card was seen: its badge goes. */
export function markAgendaSeen() {
  const task = State.tasks.find((x) => x.id === AGENDA_ID);
  if (task?.pillBadge) State.setPillBadge(AGENDA_ID, null);
}

export function registerAgenda(h: AgendaHost) {
  host = h;
  window.setInterval(tick, 30_000);
  window.setTimeout(() => void refreshAgenda(true), 4000);
}
