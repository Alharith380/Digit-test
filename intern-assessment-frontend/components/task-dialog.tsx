"use client";
import { useState, type FormEvent } from "react";
import { api } from "@/lib/api";
import { useBoard } from "@/lib/store";
import type { Task, TaskInput, User } from "@/lib/types";
import { Button, Input, Textarea } from "./ui/base";
import { Dialog, Select } from "./ui/controls";
import { notify } from "./ui/toast";

const nextStatuses = (current: string) =>
  current === "todo" ? ["todo", "in_progress"]
    : current === "in_progress" ? ["todo", "in_progress", "done"]
      : current === "done" ? ["in_progress", "done"] : [current];
export function TaskDialog({
  task,
  projectId,
  users,
  close,
  saved,
}: {
  task?: Task;
  projectId: number;
  users: User[];
  close: () => void;
  saved: () => void;
}) {
  const [status, setStatus] = useState(task?.status || "todo");
  const [priority, setPriority] = useState(task?.priority || "normal");
  const [assigneeId, setAssigneeId] = useState(task?.assigneeId != null ? String(task.assigneeId) : "unassigned");
  const options = task ? nextStatuses(task.status) : ["todo"];
  const assigneeOptions = [
    { value: "unassigned", label: "Unassigned" },
    ...users.map(user => ({ value: String(user.id), label: `${user.email} (${user.role})` })),
    ...(task?.assigneeId != null && !users.some(user => user.id === task.assigneeId)
      ? [{ value: String(task.assigneeId), label: `User #${task.assigneeId}` }] : []),
  ];
  const [busy, setBusy] = useState(false);
  const description = useBoard((s) => (task ? s.descriptions[task.id] : ""));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: TaskInput = {
      title: String(form.get("title")).trim(),
      status,
      priority,
      estimatedHours: form.get("estimate") ? Number(form.get("estimate")) : null,
      assigneeId: assigneeId === "unassigned" ? null : Number(assigneeId),
    };
    if (!input.title) return notify("Enter a task title");
    setBusy(true);
    try {
      const result = task
        ? await api<Task>(`/tasks/${task.id}`, "PATCH", input)
        : await api<Task>("/tasks", "POST", { ...input, projectId });
      useBoard.getState().describe(result.id, String(form.get("description")));
      saved();
      close();
    } catch (error) {
      notify(error);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog title={task ? "Edit task" : "New task"} close={close}>
      <form className="grid gap-4" onSubmit={submit}>
        <label>
          Title
          <Input name="title" defaultValue={task?.title} maxLength={200} required />
        </label>
        <label>
          Description
          <Textarea name="description" defaultValue={description} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          {task ? <Select label="Status" options={options} value={status} change={setStatus} /> :
            <div className="grid gap-1.5 text-sm font-medium"><span>Status</span><span className="field">todo</span></div>}
          <Select
            label="Priority"
            options={["low", "normal", "high"]}
            value={priority}
            change={setPriority}
          />
        </div>
        <Select label="Assignee" options={assigneeOptions} value={assigneeId} change={setAssigneeId} />
        <label>
          Estimated hours
          <Input name="estimate" type="number" min="0" step="any" defaultValue={task?.estimatedHours ?? ""} />
        </label>
        <Button type="submit" disabled={busy}>
          Save task
        </Button>
      </form>
    </Dialog>
  );
}
