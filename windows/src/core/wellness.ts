// The wellness pill: drink water, stand up, rest the eyes — three reminders on
// one card. The rules are pure (a clock goes in, a new state comes out) so they
// can be tested without a DOM; src/island/wellness.ts keeps the clock running
// and the state stored, src/views/wellness.ts draws the card.

export const WELLNESS_ID = "integration_wellness";

export type Reminder = "water" | "stand" | "eyes";
export const REMINDERS: readonly Reminder[] = ["water", "stand", "eyes"];

export interface WellnessConfig {
  /** Daily goal, millilitres. */
  goalMl: number;
  /** One glass, millilitres. */
  glassMl: number;
  waterEveryMin: number;
  /** Stretch / stand up. */
  standEveryMin: number;
  /** Look far away for a moment (the 20-20-20 rule). */
  eyesEveryMin: number;
  /** Quiet from this hour (0-23)… */
  quietFrom: number;
  /** …until this one. */
  quietTo: number;
  /** "Later" and an ignored reminder come back after this long. */
  snoozeMin: number;
}

export const DEFAULT_WELLNESS: WellnessConfig = {
  goalMl: 2000,
  glassMl: 250,
  waterEveryMin: 60,
  standEveryMin: 120,
  eyesEveryMin: 20,
  quietFrom: 22,
  quietTo: 8,
  snoozeMin: 10,
};

function clampInt(v: unknown, min: number, max: number, fallback: number): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

/** What a settings form (or an old store) gave, made safe: whole numbers inside sane ranges. */
export function normalizeConfig(raw: Partial<WellnessConfig> | null | undefined): WellnessConfig {
  const r = raw ?? {};
  const d = DEFAULT_WELLNESS;
  return {
    goalMl: clampInt(r.goalMl, 250, 10_000, d.goalMl),
    glassMl: clampInt(r.glassMl, 50, 1_000, d.glassMl),
    waterEveryMin: clampInt(r.waterEveryMin, 1, 720, d.waterEveryMin),
    standEveryMin: clampInt(r.standEveryMin, 1, 720, d.standEveryMin),
    eyesEveryMin: clampInt(r.eyesEveryMin, 1, 720, d.eyesEveryMin),
    quietFrom: clampInt(r.quietFrom, 0, 23, d.quietFrom),
    quietTo: clampInt(r.quietTo, 0, 23, d.quietTo),
    snoozeMin: clampInt(r.snoozeMin, 1, 120, d.snoozeMin),
  };
}

export interface WellnessState {
  /** Local calendar day the glass count belongs to (YYYY-MM-DD). */
  day: string;
  glasses: number;
  /** Unix ms each reminder is next due. */
  next: Record<Reminder, number>;
  /** A reminder that has been shown and not answered yet. */
  pending: Record<Reminder, boolean>;
}

const MIN = 60_000;

export function intervalMin(kind: Reminder, cfg: WellnessConfig): number {
  return kind === "water" ? cfg.waterEveryMin : kind === "stand" ? cfg.standEveryMin : cfg.eyesEveryMin;
}

/** Local YYYY-MM-DD. */
export function dayKey(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function freshState(now: number, cfg: WellnessConfig = DEFAULT_WELLNESS): WellnessState {
  return {
    day: dayKey(now),
    glasses: 0,
    next: {
      water: now + cfg.waterEveryMin * MIN,
      stand: now + cfg.standEveryMin * MIN,
      eyes: now + cfg.eyesEveryMin * MIN,
    },
    pending: { water: false, stand: false, eyes: false },
  };
}

/** Quiet hours: from `quietFrom` o'clock to `quietTo` o'clock, across midnight when from > to. */
export function isQuiet(ms: number, cfg: WellnessConfig = DEFAULT_WELLNESS): boolean {
  const h = new Date(ms).getHours();
  const { quietFrom: from, quietTo: to } = cfg;
  if (from === to) return false;
  return from < to ? h >= from && h < to : h >= from || h < to;
}

/** A new day starts the glass count again. */
export function rollDay(st: WellnessState, now: number): WellnessState {
  const day = dayKey(now);
  return day === st.day ? st : { ...st, day, glasses: 0 };
}

/**
 * While it is quiet nothing is due: every reminder is pushed to a full
 * interval after the quiet ends, so the morning doesn't open with three at once.
 */
export function holdQuiet(st: WellnessState, cfg: WellnessConfig, now: number): WellnessState {
  if (!isQuiet(now, cfg)) return st;
  const next = { ...st.next };
  for (const k of REMINDERS) next[k] = Math.max(next[k], now + intervalMin(k, cfg) * MIN);
  return { ...st, next };
}

/** The reminders that are due now and not already waiting for an answer. */
export function dueNow(st: WellnessState, cfg: WellnessConfig, now: number): Reminder[] {
  if (isQuiet(now, cfg)) return [];
  return REMINDERS.filter((k) => !st.pending[k] && now >= st.next[k]);
}

/** Shown: waits for an answer, and comes back after the snooze if ignored. */
export function raise(st: WellnessState, kind: Reminder, cfg: WellnessConfig, now: number): WellnessState {
  return {
    ...st,
    pending: { ...st.pending, [kind]: true },
    next: { ...st.next, [kind]: now + cfg.snoozeMin * MIN },
  };
}

/** Done (drank, stood up, looked away): the next one is a full interval away. Water counts a glass. */
export function complete(st: WellnessState, kind: Reminder, cfg: WellnessConfig, now: number): WellnessState {
  const rolled = rollDay(st, now);
  return {
    ...rolled,
    glasses: kind === "water" ? rolled.glasses + 1 : rolled.glasses,
    pending: { ...rolled.pending, [kind]: false },
    next: { ...rolled.next, [kind]: now + intervalMin(kind, cfg) * MIN },
  };
}

/** "Later": back in `snoozeMin`. */
export function snooze(st: WellnessState, kind: Reminder, cfg: WellnessConfig, now: number): WellnessState {
  return {
    ...st,
    pending: { ...st.pending, [kind]: false },
    next: { ...st.next, [kind]: now + cfg.snoozeMin * MIN },
  };
}

/** A glass taken back (a mis-click). */
export function undoGlass(st: WellnessState): WellnessState {
  return { ...st, glasses: Math.max(0, st.glasses - 1) };
}

export function glassesGoal(cfg: WellnessConfig): number {
  return Math.max(1, Math.ceil(cfg.goalMl / cfg.glassMl));
}

export function remainingMl(st: WellnessState, cfg: WellnessConfig): number {
  return Math.max(0, cfg.goalMl - st.glasses * cfg.glassMl);
}

/** 1250 → "1,25 L"; 2000 → "2 L"; 0 → "0 L". */
export function formatLiters(ml: number): string {
  const l = Math.round(ml) / 1000;
  return `${String(l).replace(".", ",")} L`;
}

/** Whole minutes until `at` (never negative). */
export function minutesUntil(at: number, now: number): number {
  return Math.max(0, Math.ceil((at - now) / MIN));
}

/** 12 → "12 min"; 102 → "1 h 42 min"; 120 → "2 h". */
export function formatWait(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

/** What the card and the pill are wearing: Portuguese, like the rest of this fork's additions. */
export const WELLNESS_TEXT = {
  name: "Saúde",
  water: "Água",
  stand: "Levantar",
  eyes: "Visão",
  drink: "Bebi",
  stood: "Levantei",
  rested: "Feito",
  later: "Depois",
  now: "Agora",
  quiet: "Silêncio até",
  waterDue: "Hora de beber água",
  standDue: "Hora de levantar e alongar",
  eyesDue: "Olhe para longe por 20 segundos",
} as const;
