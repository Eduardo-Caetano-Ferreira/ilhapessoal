// The Discord pill's list: each notification from src-tauri/src/discord.rs is
// kept (the last 20, in memory only), badges the pill, plays a sound and opens
// the island on the card. Looking at the card marks them read.

import { State } from "../core/state";
import { Sound } from "../core/sound";
import { isMuted } from "../core/mute";
import { onEvent } from "../core/bridge";
import { Bridge } from "../core/bridge";
import { DISCORD_ID, noteFromEvent, pushNote, type DiscordNote, type DiscordState } from "../core/discord";

export const Discord: { notes: DiscordNote[]; unread: number; state: DiscordState; detail: string } = {
  notes: [],
  unread: 0,
  state: "off",
  detail: "",
};

export interface DiscordHost {
  alert(view: "overview"): void;
}

function paintBadge() {
  const task = State.tasks.find((x) => x.id === DISCORD_ID);
  const waiting = Discord.unread > 0;
  if (task && (task.pillBadge === "approval") !== waiting) State.setPillBadge(DISCORD_ID, waiting ? "approval" : null);
}

/** The card is on screen: what it shows has been seen. */
export function markDiscordRead() {
  if (Discord.unread === 0) return;
  Discord.unread = 0;
  paintBadge();
}

export function clearDiscord() {
  Discord.notes = [];
  Discord.unread = 0;
  paintBadge();
  State.notify();
}

export function registerDiscord(host: DiscordHost) {
  void onEvent<unknown>("discord-notification", (raw) => {
    if (!State.settings.activeIntegrations.includes(DISCORD_ID)) return;
    const note = noteFromEvent(raw, Date.now());
    if (!note) return;
    Discord.notes = pushNote(Discord.notes, note);
    Discord.unread += 1;
    paintBadge();
    State.notify();
    if (!State.paused && !isMuted(DISCORD_ID)) {
      State.setFocus(DISCORD_ID);
      Sound.play("finish");
      host.alert("overview");
    }
  });
  void onEvent<{ state: DiscordState; detail: string }>("discord-status", (s) => {
    Discord.state = s.state;
    Discord.detail = s.detail ?? "";
    State.notify();
  });
  void Bridge.discordStatus().then((s) => {
    if (!s) return;
    Discord.state = s.state;
    Discord.detail = s.detail ?? "";
    State.notify();
  });
  State.subscribe(() => paintBadge());
}
