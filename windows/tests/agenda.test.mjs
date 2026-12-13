// The Agenda pill's iCal reading (src/core/agenda.ts): Google's events, all-day
// events, time zones, repeats, and the occurrences it cancels or moves.

import { test } from "node:test";
import assert from "node:assert/strict";
import { dayLabel, occurrences, parseIcs, startingSoon, timeLabel, upcoming, wallToMs } from "../src/core/agenda.ts";

const wrap = (...events) => ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((e) => ["BEGIN:VEVENT", ...e, "END:VEVENT"]), "END:VCALENDAR"].join("\r\n");
const U = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);

test("a single event in UTC, with escaped text and a folded line", () => {
  const ics = wrap(["UID:a", "SUMMARY:Reunião\\, geral", "DTSTART:20261214T130000Z", "DTEND:20261214T140000Z", "LOCATION:Sala 1\;", " 2"]);
  const [o] = occurrences(parseIcs(ics), U(2026, 12, 1), U(2026, 12, 31));
  assert.equal(o.title, "Reunião, geral");
  assert.equal(o.start, U(2026, 12, 14, 13));
  assert.equal(o.end, U(2026, 12, 14, 14));
  assert.equal(o.location, "Sala 1;2");
});

test("a time zone gives the right instant, daylight saving included", () => {
  // São Paulo is UTC-3 all year since 2019.
  assert.equal(wallToMs({ y: 2026, mo: 12, d: 14, h: 10, mi: 0, s: 0, tz: "America/Sao_Paulo", allDay: false }), U(2026, 12, 14, 13));
  // Paris: UTC+1 in winter, UTC+2 in summer.
  assert.equal(wallToMs({ y: 2026, mo: 1, d: 15, h: 10, mi: 0, s: 0, tz: "Europe/Paris", allDay: false }), U(2026, 1, 15, 9));
  assert.equal(wallToMs({ y: 2026, mo: 7, d: 15, h: 10, mi: 0, s: 0, tz: "Europe/Paris", allDay: false }), U(2026, 7, 15, 8));
});

test("an all-day event spans its day", () => {
  const ics = wrap(["UID:b", "SUMMARY:Feriado", "DTSTART;VALUE=DATE:20261225", "DTEND;VALUE=DATE:20261226"]);
  const [o] = occurrences(parseIcs(ics), U(2026, 12, 20), U(2026, 12, 31));
  assert.equal(o.allDay, true);
  assert.equal(timeLabel(o), "dia todo");
  assert.equal(o.end - o.start, 86_400_000);
});

test("a weekly repeat on chosen days, with a count", () => {
  const ics = wrap(["UID:c", "SUMMARY:Daily", "DTSTART:20261214T120000Z", "DTEND:20261214T123000Z", "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5"]); // 14 Dec 2026 is a Monday
  const list = occurrences(parseIcs(ics), U(2026, 12, 1), U(2027, 2, 1));
  assert.deepEqual(list.map((o) => new Date(o.start).toISOString().slice(0, 10)), ["2026-12-14", "2026-12-16", "2026-12-21", "2026-12-23", "2026-12-28"]);
  assert.equal(list[1].end - list[1].start, 30 * 60_000);
});

test("daily with an interval, an end date, and an excluded day", () => {
  const ics = wrap(["UID:d", "SUMMARY:x", "DTSTART:20261201T090000Z", "DTEND:20261201T093000Z", "RRULE:FREQ=DAILY;INTERVAL=2;UNTIL=20261211T000000Z", "EXDATE:20261205T090000Z"]);
  const list = occurrences(parseIcs(ics), U(2026, 12, 1), U(2026, 12, 31));
  assert.deepEqual(list.map((o) => new Date(o.start).getUTCDate()), [1, 3, 7, 9]);
});

test("monthly on the 31st skips short months", () => {
  const ics = wrap(["UID:e", "SUMMARY:x", "DTSTART:20260131T100000Z", "DTEND:20260131T110000Z", "RRULE:FREQ=MONTHLY;COUNT=4"]);
  const list = occurrences(parseIcs(ics), U(2026, 1, 1), U(2026, 12, 31));
  assert.deepEqual(list.map((o) => new Date(o.start).toISOString().slice(0, 10)), ["2026-01-31", "2026-03-31", "2026-05-31", "2026-07-31"]);
});

test("a moved occurrence replaces the original, a cancelled event is gone", () => {
  const ics = wrap(
    ["UID:f", "SUMMARY:Aula", "DTSTART:20261214T120000Z", "DTEND:20261214T130000Z", "RRULE:FREQ=WEEKLY;COUNT=3"],
    ["UID:f", "SUMMARY:Aula (adiada)", "RECURRENCE-ID:20261221T120000Z", "DTSTART:20261222T150000Z", "DTEND:20261222T160000Z"],
    ["UID:g", "SUMMARY:Cancelada", "STATUS:CANCELLED", "DTSTART:20261215T120000Z", "DTEND:20261215T130000Z"],
  );
  const list = occurrences(parseIcs(ics), U(2026, 12, 1), U(2026, 12, 31));
  assert.deepEqual(list.map((o) => o.title), ["Aula", "Aula (adiada)", "Aula"]);
  assert.equal(new Date(list[1].start).getUTCDate(), 22);
});

test("upcoming drops what ended; startingSoon is only the next minutes; day labels", () => {
  const ics = wrap(["UID:h", "SUMMARY:Passou", "DTSTART:20261214T080000Z", "DTEND:20261214T090000Z"], ["UID:i", "SUMMARY:Já já", "DTSTART:20261214T120500Z", "DTEND:20261214T130000Z"], ["UID:j", "SUMMARY:Depois", "DTSTART:20261214T180000Z", "DTEND:20261214T190000Z"]);
  const list = occurrences(parseIcs(ics), U(2026, 12, 14), U(2026, 12, 15));
  const now = U(2026, 12, 14, 12, 0);
  assert.deepEqual(upcoming(list, now, 5).map((o) => o.title), ["Já já", "Depois"]);
  assert.deepEqual(startingSoon(list, now, 10).map((o) => o.title), ["Já já"]);
  const noon = new Date(2026, 11, 14, 12).getTime();
  assert.equal(dayLabel(noon, noon), "Hoje");
  assert.equal(dayLabel(noon + 86_400_000, noon), "Amanhã");
  assert.match(dayLabel(noon + 3 * 86_400_000, noon), /^qui 17$/);
});
