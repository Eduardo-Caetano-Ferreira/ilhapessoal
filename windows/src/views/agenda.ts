// The Agenda card: what is on the Google Calendar next, soonest first, grouped by
// day label, with the time and the place. "Atualizar" reads it again.

import { h, clear } from "./dom";
import { State } from "../core/state";
import { AGENDA_TEXT as T, dayLabel, timeLabel, upcoming } from "../core/agenda";
import { Agenda, markAgendaSeen, refreshAgenda } from "../island/agenda";

export interface AgendaCardHost {
  el: HTMLElement;
  sync(): void;
}

export function buildAgendaCard(): AgendaCardHost {
  const el = h("div", { class: "ag-card" });

  function sync() {
    clear(el);
    const refresh = h("button", { class: "dc-clear", text: T.refresh });
    refresh.addEventListener("click", (e) => {
      e.stopPropagation();
      void refreshAgenda(true);
    });
    el.append(h("div", { class: "dc-head" }, h("div", { class: "bg-label", text: T.name }), refresh));
    const shown = State.mode === "expanded" && State.view === "overview" && el.isConnected;
    if (shown) {
      markAgendaSeen();
      void refreshAgenda();
    }
    if (Agenda.state === "setup") return void el.append(h("div", { class: "dc-status", text: T.setup }));
    if (Agenda.state === "error") return void el.append(h("div", { class: "dc-status", text: `${T.error}: ${Agenda.detail}` }));
    if (Agenda.state === "loading" || Agenda.state === "idle") return void el.append(h("div", { class: "dc-status", text: T.loading }));
    const now = Date.now();
    const items = upcoming(Agenda.events, now, 4);
    if (items.length === 0) return void el.append(h("div", { class: "dc-status", text: T.empty }));
    const list = h("div", { class: "ag-list" });
    for (const o of items) {
      list.append(h("div", { class: "ag-row" },
        h("div", { class: "ag-when" }, h("b", { text: dayLabel(o.start, now) }), h("span", { text: timeLabel(o) })),
        h("div", { class: "ag-what" }, h("b", { text: o.title }), o.location ? h("span", { text: o.location }) : null),
      ));
    }
    el.append(list);
  }

  return { el, sync };
}
