// The Discord card: the notifications that came in, newest first, and the state
// of the link to the Discord app when it is not connected.

import { h, clear } from "./dom";
import { State } from "../core/state";
import { DISCORD_TEXT as T, ago, statusLine } from "../core/discord";
import { Discord, clearDiscord, markDiscordRead } from "../island/discord";

export interface DiscordCardHost {
  el: HTMLElement;
  sync(): void;
}

export function buildDiscordCard(): DiscordCardHost {
  const el = h("div", { class: "dc-card" });

  function sync() {
    clear(el);
    const status = statusLine(Discord.state, Discord.detail);
    const head = h("div", { class: "dc-head" }, h("div", { class: "bg-label", text: T.name }));
    if (Discord.notes.length > 0) {
      const b = h("button", { class: "dc-clear", text: T.clear });
      b.addEventListener("click", (e) => {
        e.stopPropagation();
        clearDiscord();
      });
      head.append(b);
    }
    el.append(head);
    if (status) el.append(h("div", { class: "dc-status", text: status }));
    if (Discord.notes.length === 0) {
      if (!status) el.append(h("div", { class: "dc-status", text: T.empty }));
    } else {
      const now = Date.now();
      const list = h("div", { class: "dc-list" });
      for (const n of Discord.notes.slice(0, 4)) {
        list.append(h("div", { class: "dc-note" },
          h("div", { class: "dc-top" }, h("b", { text: n.title }), h("span", { text: ago(n.at, now) })),
          n.body ? h("div", { class: "dc-body", text: n.body }) : null,
        ));
      }
      el.append(list);
    }
    if (el.isConnected && State.mode === "expanded" && State.view === "overview") markDiscordRead();
  }

  return { el, sync };
}
