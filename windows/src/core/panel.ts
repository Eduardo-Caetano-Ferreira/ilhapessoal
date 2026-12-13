// The Painel pill: "Meu PC", the processor and memory load and the programs
// that weigh the most (src-tauri/src/sysmon.rs). Pure helpers, so they can be
// tested without a DOM; src/views/panel.ts draws the card.

export const PANEL_ID = "integration_panel";

export interface HeavyProcess {
  name: string;
  /** Megabytes of memory. */
  memMb: number;
}

export interface SysStats {
  cpu: number;
  ram: number;
  top: HeavyProcess[];
}

/** What the backend sends (snake_case), made safe: whole numbers 0-100, at most four programs. */
export function normalizeStats(raw: unknown): SysStats {
  const r = (raw ?? {}) as { cpu?: unknown; ram?: unknown; top?: unknown };
  const pct = (v: unknown) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : 0;
  };
  const list = Array.isArray(r.top) ? r.top : [];
  const top: HeavyProcess[] = [];
  for (const p of list.slice(0, 4)) {
    const q = p as { name?: unknown; mem_mb?: unknown };
    const mem = Number(q.mem_mb);
    if (typeof q.name === "string" && q.name && Number.isFinite(mem)) top.push({ name: q.name, memMb: Math.max(0, Math.round(mem)) });
  }
  return { cpu: pct(r.cpu), ram: pct(r.ram), top };
}

/** 312 → "312 MB"; 1536 → "1,5 GB". */
export function formatMemory(mb: number): string {
  if (mb < 1024) return `${mb} MB`;
  return `${(Math.round((mb / 1024) * 10) / 10).toString().replace(".", ",")} GB`;
}

/** Bar colour: green, amber when busy, red when nearly full. */
export function loadColor(pct: number): string {
  return pct >= 90 ? "#ff5a50" : pct >= 70 ? "#e8b94a" : "#2fa65a";
}

export const PANEL_TEXT = {
  name: "Painel",
  myPc: "Meu PC",
  cpu: "CPU",
  ram: "RAM",
  heavy: "O que está pesando",
  waiting: "Lendo o PC…",
} as const;
