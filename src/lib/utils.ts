import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatTaskNumber(taskNumber?: number | null): string | null {
  return taskNumber != null ? `#${taskNumber}` : null;
}

export function formatTaskLabel(
  task?: { task_number?: number | null; title?: string | null } | null,
  fallback = "Unknown Task",
): string {
  const title = task?.title || fallback;
  const num = formatTaskNumber(task?.task_number);
  return num ? `${num} · ${title}` : title;
}

export function matchesTaskSearch(
  task: { task_number?: number | null; title?: string | null } | null | undefined,
  rawQuery: string,
): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if ((task?.title || "").toLowerCase().includes(q)) return true;
  if (task?.task_number != null) {
    const normalized = q.startsWith("#") ? q.slice(1) : q;
    if (normalized && String(task.task_number) === normalized) return true;
    if (`#${task.task_number}`.includes(q)) return true;
  }
  return false;
}
