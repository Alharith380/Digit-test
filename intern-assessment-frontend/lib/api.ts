import { useBoard } from "./store";
import type { Attendance, Entry, Page, Task } from "./types";

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export function api<T = void>(path: string, method?: string, body?: unknown, signal?: AbortSignal): Promise<T>;
export async function api(path: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<unknown> {
  const token = useBoard.getState().session?.token;
  const response = await fetch("/api" + path, {
    method,
    signal,
    cache: "no-store",
    headers: {
      ...(token && { Authorization: "Bearer " + token }),
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  if (!response.ok) {
    let message = response.statusText;
    try {
      message = [JSON.parse(text).message || message].flat().join(", ");
    } catch {}
    throw new ApiError(message || "Request failed", response.status);
  }
  return text ? JSON.parse(text) : undefined;
}
export async function entries(taskId: number) {
  const rows = await api<Entry[]>(`/tasks/${taskId}/time-entries`);
  return rows.sort((a, b) => Date.parse(a.startedAt) - Date.parse(b.startedAt));
}
export async function attendance(path: string) {
  const rows = await api<Attendance[]>(path);
  return rows.sort((a, b) => Date.parse(b.clockIn) - Date.parse(a.clockIn));
}
export async function projectTasks(id: number) {
  const tasks: Task[] = [];
  for (let page = 1; ; page++) {
    const result = await api<Page<Task>>(`/projects/${id}/tasks?page=${page}&limit=100`);
    tasks.push(...result.items);
    if (!result.items.length || tasks.length >= result.total) return tasks;
  }
}
