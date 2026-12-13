// The Discord pill: notifications that arrive through the Discord app running on
// this computer (src-tauri/src/discord.rs). Pure helpers, testable without a DOM;
// src/island/discord.ts keeps the list, src/views/discord.ts draws the card.

export const DISCORD_ID = "integration_discord";

export interface DiscordNote {
  title: string;
  body: string;
  channelId: string;
  /** Unix ms it arrived. */
  at: number;
}

export type DiscordState = "off" | "setup" | "waiting" | "authorizing" | "connected" | "error";

export const MAX_NOTES = 20;

/** Newest first, the oldest dropped past the cap; an exact repeat within 3 s (Discord sometimes sends twice) is ignored. */
export function pushNote(list: readonly DiscordNote[], note: DiscordNote): DiscordNote[] {
  const last = list[0];
  if (last && last.title === note.title && last.body === note.body && note.at - last.at < 3000) return [...list];
  return [note, ...list].slice(0, MAX_NOTES);
}

/** The backend's event (snake_case), made safe; null when there is nothing to show. */
export function noteFromEvent(raw: unknown, at: number): DiscordNote | null {
  const r = (raw ?? {}) as { title?: unknown; body?: unknown; channel_id?: unknown };
  const title = typeof r.title === "string" ? r.title.trim() : "";
  const body = typeof r.body === "string" ? r.body.trim() : "";
  if (!title && !body) return null;
  return { title, body, channelId: typeof r.channel_id === "string" ? r.channel_id : "", at };
}

export const DISCORD_TEXT = {
  name: "Discord",
  empty: "Nenhuma notificação por enquanto",
  clear: "Limpar",
  setup: "Cole o Client ID e o Secret em Configurações",
  waiting: "Abra o Discord para conectar",
  authorizing: "Aprove o acesso na janela do Discord",
  error: "Não conectou",
} as const;

/** What the card says about the link; empty while connected or switched off. */
export function statusLine(state: DiscordState, detail: string): string {
  switch (state) {
    case "setup": return DISCORD_TEXT.setup;
    case "waiting": return detail || DISCORD_TEXT.waiting;
    case "authorizing": return DISCORD_TEXT.authorizing;
    case "error": return detail ? `${DISCORD_TEXT.error}: ${detail}` : DISCORD_TEXT.error;
    default: return "";
  }
}

/** 0-59 s → "agora"; then "5 min", "2 h". */
export function ago(at: number, now: number): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 60) return "agora";
  const m = Math.floor(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h`;
}
