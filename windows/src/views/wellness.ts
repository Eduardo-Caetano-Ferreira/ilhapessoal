// The wellness card and the reminder that comes up on its own, drawn the way
// Bugio draws them: a black island, a bold title, a big light number, a row of
// little glasses that fill with water, and light/grey pill buttons.
// Rules in core/wellness.ts, clock and storage in island/wellness.ts.

import { h, clear } from "./dom";
import { State } from "../core/state";
import {
  REMINDERS, WELLNESS_TEXT as T, formatLiters, formatWait, glassesGoal, isQuiet, minutesUntil, remainingMl,
  type Reminder,
} from "../core/wellness";
import { Wellness, completeReminder, removeGlass, snoozeReminder } from "../island/wellness";

const ICON: Record<Reminder, string> = { water: "💧", stand: "🧍", eyes: "👀" };
const TITLE: Record<Reminder, string> = { water: T.water, stand: T.stand, eyes: T.eyes };
const DONE: Record<Reminder, string> = { water: T.drink, stand: T.stood, eyes: T.rested };
const HEADLINE: Record<Reminder, string> = {
  water: "Hora de beber água",
  stand: "Hora de levantar",
  eyes: "Descanse a visão",
};
const SUBLINE: Record<Reminder, string> = {
  water: "Um copo agora ajuda o dia a render.",
  stand: "Alongue as costas e o pescoço por 2 minutos.",
  eyes: "Olhe para longe por 20 segundos.",
};

function button(label: string, light: boolean, onClick: () => void, big = false): HTMLElement {
  const b = h("button", { class: `wl-mb${light ? " cla" : ""}${big ? " big" : ""}`, text: label });
  b.addEventListener("click", (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

/** "4 de 8 copos": the big light number. */
function glassesNumber(): HTMLElement {
  const { state: st, cfg } = Wellness;
  return h("div", { class: "wl-n" }, h("span", { text: String(st.glasses) }), h("small", { text: `de ${glassesGoal(cfg)} copos` }));
}

/** The row of little glasses, filled to the count. */
function cups(): HTMLElement {
  const { state: st, cfg } = Wellness;
  const row = h("div", { class: "wl-cups" });
  for (let i = 0; i < glassesGoal(cfg); i++) {
    row.append(h("span", { class: i < st.glasses ? "wl-cup full" : "wl-cup" }, h("i")));
  }
  return row;
}

export interface WellnessCardHost {
  el: HTMLElement;
  sync(): void;
}

/** The pill's own card, always there: the water on top, the other two beneath. */
export function buildWellnessCard(): WellnessCardHost {
  const el = h("div", { class: "wl-card" });
  let timer: number | null = null;

  function smallRow(kind: Reminder): HTMLElement {
    const { state: st, cfg } = Wellness;
    const now = Date.now();
    const pending = st.pending[kind];
    const when = pending
      ? T.now
      : isQuiet(now, cfg)
        ? `${T.quiet} ${String(cfg.quietTo).padStart(2, "0")}h`
        : `em ${formatWait(minutesUntil(st.next[kind], now))}`;
    return h("div", { class: pending ? "wl-line due" : "wl-line" },
      h("span", { class: "wl-icon", text: ICON[kind] }),
      h("b", { text: TITLE[kind] }),
      h("span", { class: "wl-when", text: when }),
      h("div", { class: "grow" }),
      button(DONE[kind], pending, () => completeReminder(kind)),
    );
  }

  function sync() {
    const { state: st, cfg } = Wellness;
    clear(el);
    const left = remainingMl(st, cfg);
    el.append(
      h("div", { class: "wl-big" },
        glassesNumber(),
        h("div", { class: "wl-btns" },
          st.glasses > 0 ? button("−", false, removeGlass) : null,
          button(T.drink, true, () => completeReminder("water"), true),
        ),
      ),
      cups(),
      h("div", { class: "wl-goal", text: left > 0 ? `Meta de hoje: ${formatLiters(cfg.goalMl)} · faltam ${formatLiters(left)}` : `Meta batida: ${formatLiters(cfg.goalMl)}` }),
      smallRow("stand"),
      smallRow("eyes"),
    );
    const visible = el.isConnected && State.mode === "expanded" && State.view === "overview";
    if (visible && timer == null) {
      // The countdowns move once in a while, only while the card is on screen.
      timer = window.setInterval(() => {
        if (el.isConnected && State.mode === "expanded" && State.view === "overview") sync();
        else if (timer != null) {
          window.clearInterval(timer);
          timer = null;
        }
      }, 15_000);
    }
  }

  return { el, sync };
}

/**
 * The reminder that opens the island by itself and stays until it is answered:
 * the first one waiting, with its answer ("Feito", "Bebi"…) and "Adiar".
 */
export function buildReminderView(): { el: HTMLElement; sync(): void } {
  const body = h("div", { class: "wl-rem" });
  const el = h("div", { class: "view" }, h("div", { class: "card" }, body));
  let key = "";

  function sync() {
    const { state: st, cfg } = Wellness;
    const kind = REMINDERS.find((k) => st.pending[k]);
    if (!kind) {
      key = "";
      return;
    }
    // Rebuilt only when what it shows changes: a click must not lose its button between press and release.
    const next = `${kind}:${st.glasses}`;
    if (next === key) return;
    key = next;
    clear(body);
    body.append(h("div", { class: "wl-head" }, h("span", { class: "wl-icon", text: ICON[kind] }), h("b", { text: TITLE[kind] })));
    const snooze = button(`Adiar ${cfg.snoozeMin} min`, false, () => snoozeReminder(kind), kind === "water");
    const done = button(DONE[kind], true, () => completeReminder(kind), kind === "water");
    if (kind === "water") {
      body.append(
        h("div", { class: "wl-big" }, glassesNumber(), h("div", { class: "wl-btns" }, snooze, done)),
        cups(),
        h("div", { class: "wl-goal", text: HEADLINE.water }),
      );
    } else {
      body.append(
        h("div", { class: "wl-ask" },
          h("div", { class: "wl-text" }, h("b", { text: HEADLINE[kind] }), h("span", { text: `Agora · ${SUBLINE[kind]}` })),
        ),
        h("div", { class: "wl-btns" }, snooze, done),
      );
    }
  }

  return { el, sync };
}
