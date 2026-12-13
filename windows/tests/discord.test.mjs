// The Discord pill's helpers (src/core/discord.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_NOTES, ago, noteFromEvent, pushNote, statusLine } from "../src/core/discord.ts";

const note = (title, body, at) => ({ title, body, channelId: "1", at });

test("an event becomes a note; an empty one is nothing", () => {
  assert.deepEqual(noteFromEvent({ title: " Ana ", body: "oi", channel_id: "9" }, 5), { title: "Ana", body: "oi", channelId: "9", at: 5 });
  assert.equal(noteFromEvent({ title: "", body: "  " }, 5), null);
  assert.equal(noteFromEvent(null, 5), null);
});

test("newest first, capped, and a double delivery is ignored", () => {
  let l = [];
  l = pushNote(l, note("a", "1", 1000));
  l = pushNote(l, note("a", "1", 2000));
  assert.equal(l.length, 1, "same text within 3 s");
  l = pushNote(l, note("b", "2", 9000));
  assert.deepEqual(l.map((n) => n.title), ["b", "a"]);
  for (let i = 0; i < 40; i++) l = pushNote(l, note(`n${i}`, "x", 20000 + i * 5000));
  assert.equal(l.length, MAX_NOTES);
  assert.equal(l[0].title, "n39");
});

test("the status line says what to do, and nothing when connected", () => {
  assert.equal(statusLine("connected", ""), "");
  assert.equal(statusLine("off", ""), "");
  assert.match(statusLine("setup", ""), /Client ID/);
  assert.equal(statusLine("waiting", "Abra o Discord"), "Abra o Discord");
  assert.match(statusLine("error", "x"), /x$/);
});

test("how long ago", () => {
  assert.equal(ago(0, 30_000), "agora");
  assert.equal(ago(0, 5 * 60_000), "5 min");
  assert.equal(ago(0, 3 * 3_600_000), "3 h");
});
