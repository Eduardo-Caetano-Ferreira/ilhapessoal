// The Tarefas card: a field to add, the list with a check circle on each task
// (tap to finish it), an × to delete, and "Limpar feitas".

import { h, clear } from "./dom";
import { TASKS_TEXT as T, counts, ordered } from "../core/tasks";
import { Tasks, addTask, clearDoneTasks, removeTask, toggleTask } from "../island/tasks";

export interface TasksCardHost {
  el: HTMLElement;
  sync(): void;
}

export function buildTasksCard(host: { keyboard(on: boolean): void }): TasksCardHost {
  const field = h("input", { class: "td-input", type: "text", placeholder: T.placeholder, maxlength: "140" }) as HTMLInputElement;
  const list = h("div", { class: "td-list" });
  const count = h("span", { class: "td-count" });
  const clearBtn = h("button", { class: "dc-clear", text: T.clearDone });
  const el = h("div", { class: "td-card" },
    h("div", { class: "dc-head" }, h("div", { class: "bg-label", text: T.name }), h("div", { class: "td-meta" }, count, clearBtn)),
    field,
    list,
  );
  // The island takes the keyboard while the field is in use, and gives it back.
  field.addEventListener("focus", () => host.keyboard(true));
  field.addEventListener("blur", () => host.keyboard(false));
  field.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter" && field.value.trim()) {
      addTask(field.value);
      field.value = "";
    }
  });
  clearBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    clearDoneTasks();
  });

  let key = "";
  function sync() {
    const items = ordered(Tasks.list);
    const next = JSON.stringify(items.map((x) => [x.id, x.text, x.done]));
    if (next === key) return; // the field keeps its text and focus: only the list is redrawn
    key = next;
    const c = counts(Tasks.list);
    count.textContent = Tasks.list.length ? `${c.open} abertas` : "";
    clearBtn.style.display = c.done > 0 ? "" : "none";
    clear(list);
    if (items.length === 0) list.append(h("div", { class: "dc-status", text: T.empty }));
    for (const t of items) {
      const check = h("button", { class: t.done ? "td-check on" : "td-check", title: t.done ? "Reabrir" : "Concluir" }, h("i"));
      check.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleTask(t.id);
      });
      const del = h("button", { class: "td-del", title: "Apagar", text: "×" });
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        removeTask(t.id);
      });
      list.append(h("div", { class: t.done ? "td-row done" : "td-row" }, check, h("span", { class: "td-text", text: t.text }), del));
    }
  }

  return { el, sync };
}
