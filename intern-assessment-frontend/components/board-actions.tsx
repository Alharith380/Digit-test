"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";
import { Button, Input } from "./ui/base";
import { Dialog } from "./ui/controls";
import { notify } from "./ui/toast";

type Action =
  | { kind: "create" }
  | { kind: "rename"; project: Project; saved: (project: Project) => void }
  | { kind: "deleteProject"; project: Project }
  | { kind: "deleteTask"; task: { id: number; title: string }; deleted: () => void };

export function BoardAction(action: Action) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const deleting = action.kind === "deleteProject" || action.kind === "deleteTask";
  const title = { create: "New project", rename: "Rename project",
    deleteProject: "Delete project", deleteTask: "Delete task" }[action.kind];
  const close = () => { if (!busy) setOpen(false); };
  function show() {
    setName(action.kind === "rename" ? action.project.name : "");
    setOpen(true);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || (!deleting && !name.trim())) return;
    setBusy(true);
    try {
      const input = { name: name.trim() };
      switch (action.kind) {
        case "create": {
          const project = await api<Project>("/projects", "POST", input);
          router.push(`/projects/${project.id}`);
          break;
        }
        case "rename":
          action.saved(await api<Project>(`/projects/${action.project.id}`, "PATCH", input));
          break;
        case "deleteProject":
          await api(`/projects/${action.project.id}`, "DELETE");
          router.replace("/projects");
          break;
        case "deleteTask":
          await api(`/tasks/${action.task.id}`, "DELETE");
          action.deleted();
      }
      setOpen(false);
    } catch (error) {
      notify(error);
    } finally {
      setBusy(false);
    }
  }
  return <>
    {action.kind === "deleteTask"
      ? <button className="text-red-700 hover:underline" aria-label={`Delete task ${action.task.title}`} onClick={show}>Delete</button>
      : <Button size="sm" variant={action.kind === "create" ? "default" : "outline"}
          className={deleting ? "text-red-700" : undefined} onClick={show}>{title}</Button>}
    {open && <Dialog title={title} close={close}>
      <form className="space-y-4" onSubmit={submit}>
        {deleting ? <p className="break-words text-sm text-slate-700">
          Permanently delete <strong>{action.kind === "deleteTask" ? action.task.title : action.project.name}</strong>
          {action.kind === "deleteTask" ? " and its time entries?" : ", all its tasks and their time entries?"} This cannot be undone.
        </p> : <label className="block text-sm">Project name
          <Input autoFocus required maxLength={150} value={name} disabled={busy} onChange={e => setName(e.target.value)} />
        </label>}
        <div className="row justify-end">
          <Button type="button" variant="outline" disabled={busy} onClick={close}>Cancel</Button>
          <Button type="submit" variant={deleting ? "destructive" : "default"} disabled={busy || (!deleting && !name.trim())}>
            {busy ? "Working…" : deleting ? title : action.kind === "create" ? "Create project" : "Save changes"}
          </Button>
        </div>
      </form>
    </Dialog>}
  </>;
}
