// The Tarefas pill: a to-do list. Pure rules (a list goes in, a new list comes
// out) so they can be tested without a DOM; src/island/tasks.ts keeps it stored
// and src/views/tasks.ts draws the card.

export const TASKS_ID = "integration_tasks";
export const TASKS_KEY = "coucou.tasks.v1";

export interface Todo {
  id: string;
  text: string;
  done: boolean;
  /** Unix ms it was added. */
  at: number;
}

export const MAX_TODOS = 100;
export const MAX_TEXT = 140;

/** Adds a task at the top; blank text, or a full list, changes nothing. */
export function addTodo(list: readonly Todo[], text: string, now: number): Todo[] {
  const t = text.trim().replace(/\s+/g, " ").slice(0, MAX_TEXT);
  if (!t || list.length >= MAX_TODOS) return [...list];
  return [{ id: `${now.toString(36)}${list.length.toString(36)}`, text: t, done: false, at: now }, ...list];
}

export function toggleTodo(list: readonly Todo[], id: string): Todo[] {
  return list.map((x) => (x.id === id ? { ...x, done: !x.done } : x));
}

export function removeTodo(list: readonly Todo[], id: string): Todo[] {
  return list.filter((x) => x.id !== id);
}

export function clearDone(list: readonly Todo[]): Todo[] {
  return list.filter((x) => !x.done);
}

/** Open tasks first (newest first), finished ones after. */
export function ordered(list: readonly Todo[]): Todo[] {
  return [...list.filter((x) => !x.done), ...list.filter((x) => x.done)];
}

export function counts(list: readonly Todo[]): { open: number; done: number } {
  const done = list.filter((x) => x.done).length;
  return { open: list.length - done, done };
}

/** A stored list made safe: only well-formed entries, at most MAX_TODOS. */
export function normalizeTodos(raw: unknown): Todo[] {
  if (!Array.isArray(raw)) return [];
  const out: Todo[] = [];
  for (const r of raw.slice(0, MAX_TODOS)) {
    const x = r as Partial<Todo>;
    if (typeof x?.id === "string" && typeof x.text === "string" && x.text.trim()) {
      out.push({ id: x.id, text: x.text.slice(0, MAX_TEXT), done: x.done === true, at: Number.isFinite(x.at) ? Number(x.at) : 0 });
    }
  }
  return out;
}

export const TASKS_TEXT = {
  name: "Tarefas",
  placeholder: "Nova tarefa…",
  empty: "Nada pra fazer. Escreva acima e aperte Enter.",
  clearDone: "Limpar feitas",
} as const;
