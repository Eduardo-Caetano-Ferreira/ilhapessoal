// The Tarefas pill's rules (src/core/tasks.ts).

import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_TEXT, MAX_TODOS, addTodo, clearDone, counts, normalizeTodos, ordered, removeTodo, toggleTodo } from "../src/core/tasks.ts";

test("a task is added at the top, trimmed; a blank one is not", () => {
  let l = addTodo([], "  comprar   pão ", 1);
  l = addTodo(l, "ligar pro cliente", 2);
  assert.deepEqual(l.map((x) => x.text), ["ligar pro cliente", "comprar pão"]);
  assert.equal(addTodo(l, "   ", 3).length, 2);
  assert.equal(addTodo([], "x".repeat(500), 1)[0].text.length, MAX_TEXT);
  assert.equal(new Set(l.map((x) => x.id)).size, 2, "ids differ");
});

test("the list is capped", () => {
  let l = [];
  for (let i = 0; i < MAX_TODOS + 5; i++) l = addTodo(l, `t${i}`, i);
  assert.equal(l.length, MAX_TODOS);
});

test("finishing, deleting and clearing the finished", () => {
  let l = addTodo(addTodo(addTodo([], "a", 1), "b", 2), "c", 3);
  const b = l.find((x) => x.text === "b").id;
  l = toggleTodo(l, b);
  assert.deepEqual(counts(l), { open: 2, done: 1 });
  assert.deepEqual(ordered(l).map((x) => x.text), ["c", "a", "b"], "open first, finished last");
  assert.deepEqual(clearDone(l).map((x) => x.text), ["c", "a"]);
  assert.equal(removeTodo(l, b).length, 2);
  assert.equal(toggleTodo(l, b).find((x) => x.id === b).done, false);
});

test("a damaged store gives a clean list", () => {
  assert.deepEqual(normalizeTodos("x"), []);
  const l = normalizeTodos([{ id: "1", text: "ok", done: true, at: 5 }, { id: 2, text: "bad" }, { id: "3", text: "  " }, null]);
  assert.deepEqual(l, [{ id: "1", text: "ok", done: true, at: 5 }]);
});
