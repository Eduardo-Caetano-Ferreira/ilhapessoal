// The Agenda pill: Google Calendar through its "secret address in iCal format"
// (Calendar settings → Integrate calendar). Read-only: the .ics text is fetched by
// src-tauri/src/agenda.rs, parsed here (the pieces Google uses: events, all-day
// events, time zones, simple repeats and the occurrences it cancels or moves).
// Pure, so it can be tested without a DOM.

export const AGENDA_ID = "integration_agenda";
export const AGENDA_KEY = "google-calendar-ics";

export interface Occurrence {
  id: string;
  title: string;
  /** Unix ms. For an all-day event: local midnight of its first day. */
  start: number;
  end: number;
  allDay: boolean;
  location: string;
}

interface Wall {
  y: number; mo: number; d: number; h: number; mi: number; s: number;
  /** IANA zone, "UTC", or null for a floating (local) time. */
  tz: string | null;
  allDay: boolean;
}

interface RawEvent {
  uid: string;
  title: string;
  location: string;
  start: Wall;
  end: Wall | null;
  rrule: Record<string, string> | null;
  exdates: number[];
  recurrenceId: number | null;
  cancelled: boolean;
}

// ── Text ──────────────────────────────────────────────────────────────────────

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function unescapeText(v: string): string {
  return v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
}

/** "DTSTART;TZID=Europe/Paris:20260101T100000" → name, params, value. */
function splitLine(line: string): { name: string; params: Record<string, string>; value: string } | null {
  const colon = line.indexOf(":");
  if (colon < 0) return null;
  const [name, ...rest] = line.slice(0, colon).split(";");
  const params: Record<string, string> = {};
  for (const p of rest) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

// ── Time ──────────────────────────────────────────────────────────────────────

/** Offset of `tz` from UTC at `utcMs`, in ms. */
function zoneOffset(utcMs: number, tz: string): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
  });
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(utcMs))) if (x.type !== "literal") p[x.type] = Number(x.value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(utcMs / 1000) * 1000;
}

export function wallToMs(w: Wall): number {
  if (w.allDay || w.tz == null) return new Date(w.y, w.mo - 1, w.d, w.h, w.mi, w.s).getTime();
  const guess = Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s);
  if (w.tz === "UTC") return guess;
  try {
    let ms = guess - zoneOffset(guess, w.tz);
    ms = guess - zoneOffset(ms, w.tz); // the offset at the result, across a daylight-saving change
    return ms;
  } catch {
    return new Date(w.y, w.mo - 1, w.d, w.h, w.mi, w.s).getTime(); // an unknown zone name: local time
  }
}

function parseWall(value: string, params: Record<string, string>): Wall | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const allDay = m[4] === undefined || params.VALUE === "DATE";
  return {
    y: +m[1], mo: +m[2], d: +m[3], h: +(m[4] ?? 0), mi: +(m[5] ?? 0), s: +(m[6] ?? 0),
    tz: allDay ? null : m[7] ? "UTC" : params.TZID ?? null,
    allDay,
  };
}

// ── Parsing ───────────────────────────────────────────────────────────────────

export function parseIcs(text: string): RawEvent[] {
  const out: RawEvent[] = [];
  let cur: Partial<RawEvent> | null = null;
  for (const line of unfold(text)) {
    if (line === "BEGIN:VEVENT") {
      cur = { uid: "", title: "", location: "", end: null, rrule: null, exdates: [], recurrenceId: null, cancelled: false };
      continue;
    }
    if (line === "END:VEVENT") {
      if (cur?.start) out.push(cur as RawEvent);
      cur = null;
      continue;
    }
    if (!cur) continue;
    const p = splitLine(line);
    if (!p) continue;
    switch (p.name) {
      case "UID": cur.uid = p.value; break;
      case "SUMMARY": cur.title = unescapeText(p.value); break;
      case "LOCATION": cur.location = unescapeText(p.value); break;
      case "STATUS": cur.cancelled = p.value.toUpperCase() === "CANCELLED"; break;
      case "DTSTART": cur.start = parseWall(p.value, p.params) ?? undefined; break;
      case "DTEND": cur.end = parseWall(p.value, p.params); break;
      case "RRULE": {
        const r: Record<string, string> = {};
        for (const part of p.value.split(";")) {
          const eq = part.indexOf("=");
          if (eq > 0) r[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1);
        }
        cur.rrule = r;
        break;
      }
      case "EXDATE":
        for (const v of p.value.split(",")) {
          const w = parseWall(v, p.params);
          if (w) cur.exdates!.push(wallToMs(w));
        }
        break;
      case "RECURRENCE-ID": {
        const w = parseWall(p.value, p.params);
        if (w) cur.recurrenceId = wallToMs(w);
        break;
      }
    }
  }
  return out;
}

// ── Occurrences ───────────────────────────────────────────────────────────────

const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
const DAY_MS = 86_400_000;

function addDays(w: Wall, n: number): Wall {
  const d = new Date(Date.UTC(w.y, w.mo - 1, w.d + n));
  return { ...w, y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate() };
}

function addMonths(w: Wall, n: number): Wall | null {
  const total = w.y * 12 + (w.mo - 1) + n;
  const y = Math.floor(total / 12);
  const mo = (total % 12) + 1;
  // A 31st in a month of 30 days is skipped, as Google does.
  if (new Date(Date.UTC(y, mo - 1, w.d)).getUTCMonth() !== mo - 1) return null;
  return { ...w, y, mo };
}

function untilMs(v: string | undefined): number {
  if (!v) return Infinity;
  const w = parseWall(v.length === 8 ? v : v.endsWith("Z") ? v : `${v}Z`, {});
  return w ? wallToMs(w) + (w.allDay ? DAY_MS : 0) : Infinity;
}

/** The start of each occurrence of a repeating event, in wall-clock terms, from its first one. */
function* walls(ev: RawEvent, limit: number): Generator<Wall> {
  const r = ev.rrule;
  const first = ev.start;
  if (!r) {
    yield first;
    return;
  }
  const interval = Math.max(1, Number(r.INTERVAL) || 1);
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  const until = untilMs(r.UNTIL);
  let n = 0;
  const emit = (w: Wall | null): "stop" | "skip" | Wall => {
    if (!w) return "skip";
    const ms = wallToMs(w);
    if (ms < wallToMs(first)) return "skip";
    if (ms > until || n >= count) return "stop";
    n++;
    return w;
  };
  let guard = 0;
  switch (r.FREQ) {
    case "DAILY":
      for (let i = 0; guard++ < 4000; i += interval) {
        const w = emit(addDays(first, i));
        if (w === "stop" || (w !== "skip" && wallToMs(w) > limit)) return;
        if (w !== "skip") yield w;
      }
      return;
    case "WEEKLY": {
      const days = r.BYDAY ? r.BYDAY.split(",").map((x) => DAYS.indexOf(x.slice(-2))).filter((x) => x >= 0) : [new Date(Date.UTC(first.y, first.mo - 1, first.d)).getUTCDay()];
      const dow = new Date(Date.UTC(first.y, first.mo - 1, first.d)).getUTCDay();
      const weekStart = addDays(first, -((dow + 6) % 7)); // Monday of the first week
      for (let i = 0; guard++ < 1500; i += interval) {
        for (const day of [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7))) {
          const w = emit(addDays(weekStart, i * 7 + ((day + 6) % 7)));
          if (w === "stop" || (w !== "skip" && wallToMs(w) > limit)) return;
          if (w !== "skip") yield w;
        }
      }
      return;
    }
    case "MONTHLY":
    case "YEARLY": {
      const step = r.FREQ === "YEARLY" ? 12 * interval : interval;
      for (let i = 0; guard++ < 1500; i += step) {
        const w = emit(addMonths(first, i));
        if (w === "stop" || (w !== "skip" && wallToMs(w) > limit)) return;
        if (w !== "skip") yield w;
      }
      return;
    }
    default:
      yield first;
  }
}

/** Every occurrence that overlaps [from, to], by start time. */
export function occurrences(events: readonly RawEvent[], from: number, to: number): Occurrence[] {
  // A moved or changed occurrence replaces the one it names.
  const replaced = new Map<string, Set<number>>();
  for (const e of events) {
    if (e.recurrenceId != null) {
      if (!replaced.has(e.uid)) replaced.set(e.uid, new Set());
      replaced.get(e.uid)!.add(e.recurrenceId);
    }
  }
  const out: Occurrence[] = [];
  for (const e of events) {
    if (e.cancelled) continue;
    const startMs = wallToMs(e.start);
    const endMs = e.end ? wallToMs(e.end) : e.start.allDay ? startMs + DAY_MS : startMs;
    const length = Math.max(0, endMs - startMs);
    const skip = new Set([...e.exdates, ...(replaced.get(e.uid) ?? [])]);
    const starts = e.recurrenceId != null ? [e.start] : walls(e, to);
    for (const w of starts) {
      const s = wallToMs(w);
      if (e.recurrenceId == null && skip.has(s)) continue;
      const end = e.end && !e.rrule ? endMs : s + length;
      if (end < from && s < from) continue;
      if (s > to) break;
      out.push({ id: `${e.uid}@${s}`, title: e.title || "(sem título)", start: s, end, allDay: e.start.allDay, location: e.location });
    }
  }
  return out.sort((a, b) => a.start - b.start || a.title.localeCompare(b.title));
}

// ── Showing ───────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

export function timeLabel(o: Occurrence): string {
  if (o.allDay) return "dia todo";
  const a = new Date(o.start);
  return `${pad(a.getHours())}:${pad(a.getMinutes())}`;
}

/** "Hoje", "Amanhã", else "sex 18". */
export function dayLabel(ms: number, now: number): string {
  const a = new Date(ms);
  const t = new Date(now);
  const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const diff = Math.round((day(a) - day(t)) / DAY_MS);
  if (diff === 0) return "Hoje";
  if (diff === 1) return "Amanhã";
  return `${["dom", "seg", "ter", "qua", "qui", "sex", "sáb"][a.getDay()]} ${a.getDate()}`;
}

/** What is on or still to come, soonest first: ones that ended are dropped. */
export function upcoming(list: readonly Occurrence[], now: number, max: number): Occurrence[] {
  return list.filter((o) => (o.allDay ? o.end > now : o.end > now || o.start >= now)).slice(0, max);
}

/** Timed events starting within `minutes` from now, not started yet. */
export function startingSoon(list: readonly Occurrence[], now: number, minutes: number): Occurrence[] {
  return list.filter((o) => !o.allDay && o.start > now && o.start - now <= minutes * 60_000);
}

export const AGENDA_TEXT = {
  name: "Agenda",
  empty: "Nada marcado nos próximos dias",
  setup: "Cole o endereço secreto do Google Agenda em Configurações",
  loading: "Sincronizando…",
  error: "Não sincronizou",
  refresh: "Atualizar",
} as const;
