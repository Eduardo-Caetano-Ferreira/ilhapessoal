// The Painel pill's helpers (src/core/panel.ts): what the backend sends, made safe.

import { test } from "node:test";
import assert from "node:assert/strict";
import { formatMemory, loadColor, normalizeStats } from "../src/core/panel.ts";

test("the backend's numbers are clamped to whole percentages", () => {
  assert.deepEqual(normalizeStats({ cpu: 7.4, ram: 140, top: [] }), { cpu: 7, ram: 100, top: [] });
  assert.deepEqual(normalizeStats(null), { cpu: 0, ram: 0, top: [] });
  assert.equal(normalizeStats({ cpu: "x", ram: -3 }).cpu, 0);
  assert.equal(normalizeStats({ cpu: 1, ram: -3 }).ram, 0);
});

test("at most four programs, and a broken entry is dropped", () => {
  const top = [1, 2, 3, 4, 5].map((i) => ({ name: `p${i}`, mem_mb: i * 100 }));
  const s = normalizeStats({ cpu: 1, ram: 1, top: [{ name: "", mem_mb: 5 }, { mem_mb: 9 }, ...top] });
  assert.deepEqual(s.top.map((p) => p.name), ["p1", "p2"], "the first four entries are looked at, the broken ones skipped");
});

test("memory reads in MB, then GB with a decimal comma", () => {
  assert.equal(formatMemory(312), "312 MB");
  assert.equal(formatMemory(1536), "1,5 GB");
  assert.equal(formatMemory(2048), "2 GB");
});

test("the bar turns amber then red as the load climbs", () => {
  assert.equal(loadColor(10), "#2fa65a");
  assert.equal(loadColor(75), "#e8b94a");
  assert.equal(loadColor(95), "#ff5a50");
});
