// Synced lyrics for the Spotify card (src/core/lyrics.ts, src/views/spotify.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { lyricAt, lyricIndex, parseLrc } from "../src/core/lyrics.ts";

const LRC = `[ar:Daft Punk]
[ti:Get Lucky]
[00:12.50] Like the legend of the phoenix
[00:20.00]
[00:25.10][01:05.00] We're up all night
no stamp here
`;

test("an LRC text becomes timed lines in order, with tags and unstamped lines skipped", () => {
  const lines = parseLrc(LRC);
  assert.deepEqual(lines.map((l) => l.text), ["Like the legend of the phoenix", "", "We're up all night", "We're up all night"]);
  assert.ok(lines.every((l, i) => i === 0 || lines[i - 1].at <= l.at), "sorted by time");
  assert.equal(lines[0].at, 12.5);
  assert.equal(lines[3].at, 65, "a second stamp repeats the line");
});

test("the line on is the last one that has started; none before the first", () => {
  const lines = parseLrc(LRC);
  assert.equal(lyricIndex(lines, 3), -1);
  assert.equal(lyricAt(lines, 3), "");
  assert.equal(lyricAt(lines, 15), "Like the legend of the phoenix");
  assert.equal(lyricAt(lines, 22), "", "a blank stamp is an instrumental break");
  assert.equal(lyricAt(lines, 30), "We're up all night");
  assert.equal(lyricAt(lines, 999), "We're up all night", "past the last line it stays on it");
});

test("text without any stamp gives no lines", () => {
  assert.deepEqual(parseLrc("just words\nno times"), []);
});
