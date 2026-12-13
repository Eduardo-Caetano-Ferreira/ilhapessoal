// The wellness pill's rules (src/core/wellness.ts): which reminder is due,
// what answering it does, and the quiet hours.

import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_WELLNESS as cfg, complete, dayKey, dueNow, formatLiters, formatWait, freshState, glassesGoal, holdQuiet,
  isQuiet, raise, remainingMl, rollDay, snooze, undoGlass,
} from "../src/core/wellness.ts";

const at = (h, m = 0, d = 10) => new Date(2026, 11, d, h, m).getTime();
const MIN = 60_000;

test("a reminder is due once its time has come, not before", () => {
  const st = freshState(at(10), cfg);
  assert.deepEqual(dueNow(st, cfg, at(10, 19)), []);
  assert.deepEqual(dueNow(st, cfg, at(10, 20)), ["eyes"]);
  assert.deepEqual(dueNow(st, cfg, at(12)), ["water", "stand", "eyes"]);
});

test("a shown reminder waits for an answer and comes back after the snooze", () => {
  let st = freshState(at(10), cfg);
  st = raise(st, "eyes", cfg, at(10, 20));
  assert.equal(st.pending.eyes, true);
  assert.deepEqual(dueNow(st, cfg, at(10, 25)), [], "not shown twice while it waits");
  st = snooze(st, "eyes", cfg, at(10, 25));
  assert.equal(st.pending.eyes, false);
  assert.deepEqual(dueNow(st, cfg, at(10, 34)), []);
  assert.deepEqual(dueNow(st, cfg, at(10, 35)), ["eyes"]);
});

test("drinking counts a glass and moves the next one a full interval away", () => {
  let st = freshState(at(10), cfg);
  st = complete(st, "water", cfg, at(11));
  assert.equal(st.glasses, 1);
  assert.equal(st.next.water, at(12));
  assert.equal(remainingMl(st, cfg), 1750);
  st = complete(st, "eyes", cfg, at(11));
  assert.equal(st.glasses, 1, "only water counts glasses");
  assert.equal(undoGlass(undoGlass(st)).glasses, 0, "never below zero");
});

test("a new day starts the glasses again", () => {
  let st = freshState(at(10), cfg);
  st = complete(st, "water", cfg, at(11));
  assert.equal(rollDay(st, at(23)).glasses, 1);
  assert.equal(rollDay(st, at(9, 0, 11)).glasses, 0);
  assert.notEqual(dayKey(at(10)), dayKey(at(10, 0, 11)));
});

test("nothing is due in the quiet hours, and the morning does not open with all three", () => {
  assert.equal(isQuiet(at(23), cfg), true);
  assert.equal(isQuiet(at(3), cfg), true);
  assert.equal(isQuiet(at(8), cfg), false);
  assert.equal(isQuiet(at(21, 59), cfg), false);
  const st = freshState(at(20), cfg);
  assert.deepEqual(dueNow(st, cfg, at(23)), []);
  const held = holdQuiet(st, cfg, at(23));
  assert.deepEqual(dueNow(held, cfg, at(8)).length, 0, "pushed past the end of the quiet");
  assert.ok(held.next.eyes >= at(23) + 20 * MIN);
});

test("the goal is counted in glasses and shown in litres and minutes the way people say them", () => {
  assert.equal(glassesGoal(cfg), 8);
  assert.equal(formatLiters(1250), "1,25 L");
  assert.equal(formatLiters(2000), "2 L");
  assert.equal(formatWait(12), "12 min");
  assert.equal(formatWait(102), "1 h 42 min");
  assert.equal(formatWait(120), "2 h");
});

test("settings out of range or not numbers are kept to something sane", async () => {
  const { normalizeConfig, DEFAULT_WELLNESS } = await import("../src/core/wellness.ts");
  const n = normalizeConfig({ eyesEveryMin: 0, quietFrom: 30, goalMl: "abc", waterEveryMin: 45.4 });
  assert.equal(n.eyesEveryMin, 1, "at least a minute");
  assert.equal(n.quietFrom, 23, "an hour of the day");
  assert.equal(n.goalMl, DEFAULT_WELLNESS.goalMl, "not a number: the default");
  assert.equal(n.waterEveryMin, 45);
  assert.deepEqual(normalizeConfig(null), DEFAULT_WELLNESS);
});
