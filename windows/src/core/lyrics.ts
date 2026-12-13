// Synced lyrics for the Spotify card: the LRC text src-tauri/src/spotify.rs
// fetches (spotify_lyrics), parsed into timed lines, and the rule for which
// line is on at a given position. Pure, so it can be tested without a DOM.

export interface LyricLine {
  /** Seconds from the start of the track. */
  at: number;
  text: string;
}

/**
 * LRC → lines, sorted by time. `[mm:ss.xx] text`; a line may carry several
 * stamps (a repeated chorus). Tags such as `[ar:…]` and lines without a stamp
 * are skipped. A blank line is kept: it is an instrumental break.
 */
export function parseLrc(raw: string): LyricLine[] {
  const out: LyricLine[] = [];
  const stamp = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
  for (const row of raw.split(/\r?\n/)) {
    const stamps = [...row.matchAll(stamp)];
    if (stamps.length === 0) continue;
    const text = row.replace(stamp, "").trim();
    for (const m of stamps) {
      const frac = m[3] ? Number(`0.${m[3]}`) : 0;
      out.push({ at: Number(m[1]) * 60 + Number(m[2]) + frac, text });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

/** Index of the line being sung at `position` seconds, or -1 before the first. */
export function lyricIndex(lines: readonly LyricLine[], position: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].at <= position) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** The text on screen at `position`; empty before the first line or in a break. */
export function lyricAt(lines: readonly LyricLine[], position: number): string {
  const i = lyricIndex(lines, position);
  return i < 0 ? "" : lines[i].text;
}
