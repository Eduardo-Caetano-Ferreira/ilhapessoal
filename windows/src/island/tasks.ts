// The Tarefas pill's list, kept in the browser storage so it survives restarts
// (core/tasks.ts holds the rules).

import { State } from "../core/state";
import {
  TASKS_KEY, addTodo, clearDone, normalizeTodos, removeTodo, toggleTodo, type Todo,
} from "../core/tasks";

export const Tasks: { list: Todo[] } = { list: load() };

function load(): Todo[] {
  try {
    return normalizeTodos(JSON.parse(localStorage.getItem(TASKS_KEY) ?? "[]"));
  } catch {
    return [];
  }
}

function set(next: Todo[]) {
  Tasks.list = next;
  try {
    localStorage.setItem(TASKS_KEY, JSON.stringify(next));
  } catch {
    /* storage is a nicety */
  }
  State.notify();
}

export const addTask = (text: string) => set(addTodo(Tasks.list, text, Date.now()));
export const toggleTask = (id: string) => set(toggleTodo(Tasks.list, id));
export const removeTask = (id: string) => set(removeTodo(Tasks.list, id));
export const clearDoneTasks = () => set(clearDone(Tasks.list));

// The settings window or another window changed the list.
if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("storage", (e) => {
    if (e.key === TASKS_KEY) {
      Tasks.list = load();
      State.notify();
    }
  });
}
