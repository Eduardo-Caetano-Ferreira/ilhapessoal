// The Painel card: "Meu PC" — processor, memory and the four programs that
// weigh the most. Reads src-tauri/src/sysmon.rs every few seconds, and only
// while the card is on screen (0 % work when the island is folded).

import { h, clear } from "./dom";
import { State } from "../core/state";
import { Bridge } from "../core/bridge";
import { PANEL_TEXT as T, formatMemory, loadColor, normalizeStats, type SysStats } from "../core/panel";

const EVERY_MS = 2500;

export interface PanelCardHost {
  el: HTMLElement;
  sync(): void;
}

function meter(label: string, pct: number): HTMLElement {
  const fill = h("i");
  fill.style.width = `${pct}%`;
  fill.style.background = loadColor(pct);
  return h("div", { class: "pn-meter" },
    h("div", { class: "pn-meter-head" }, h("span", { text: label }), h("b", { text: `${pct}%` })),
    h("div", { class: "pn-bar" }, fill),
  );
}

export function buildPanelCard(): PanelCardHost {
  const el = h("div", { class: "pn-card" });
  let stats: SysStats | null = null;
  let timer: number | null = null;
  let busy = false;

  const onScreen = () => el.isConnected && State.mode === "expanded" && State.view === "overview";

  function draw() {
    clear(el);
    if (!stats) {
      el.append(h("div", { class: "pn-col" }, h("div", { class: "bg-label", text: T.myPc }), h("div", { class: "pn-wait", text: T.waiting })));
      return;
    }
    const loads = h("div", { class: "pn-col" }, h("div", { class: "bg-label", text: T.myPc }), meter(T.cpu, stats.cpu), meter(T.ram, stats.ram));
    const heavy = h("div", { class: "pn-col" }, h("div", { class: "bg-label", text: T.heavy }));
    for (const p of stats.top) {
      heavy.append(h("div", { class: "pn-proc" }, h("span", { text: p.name }), h("b", { text: formatMemory(p.memMb) })));
    }
    clear(el);
    el.append(loads, heavy);
  }

  async function poll() {
    if (busy) return;
    busy = true;
    try {
      const raw = await Bridge.sysmonStats();
      if (raw) stats = normalizeStats(raw);
    } finally {
      busy = false;
    }
    if (onScreen()) draw();
  }

  function sync() {
    draw();
    if (onScreen() && timer == null) {
      void poll();
      timer = window.setInterval(() => {
        if (onScreen()) void poll();
        else if (timer != null) {
          window.clearInterval(timer);
          timer = null;
        }
      }, EVERY_MS);
    }
  }

  return { el, sync };
}
