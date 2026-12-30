"use client";
import { BoardAction } from "@/components/board-actions";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useBoard } from "@/lib/store";
import type { Page, Project, Task, User } from "@/lib/types";
import { Badge, Button, Card, Input, Table } from "@/components/ui/base";
import { EmptyState } from "@/components/ui/empty-state";
import { Dialog } from "@/components/ui/controls";
import { TaskDialog } from "@/components/task-dialog";
import { TaskPanel } from "@/components/task-panel";
import { ProjectTime } from "@/components/project-time";
import { notify } from "@/components/ui/toast";

const limit = 8;
function initials(email: string) {
  const name = email.split("@")[0];
  const parts = name.split(/[._-]+/).filter(Boolean);
  return (parts.length > 1 ? parts[0][0] + parts[1][0] : name.slice(0, 2)).toUpperCase();
}
function AssigneeCell({ id, users }: { id: number | null; users: User[] }) {
  if (id === null) return <span className="text-slate-500">Unassigned</span>;
  const email = users.find(user => user.id === id)?.email ?? `User #${id}`;
  return <span className="inline-flex items-center gap-2">
    <span aria-hidden="true" title={email}
      className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-100 text-[11px] font-semibold text-teal-900">
      {initials(email)}
    </span>
    <span>{email}</span>
  </span>;
}
export default function ProjectPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const [project, setProject] = useState<Project>();
  const [users, setUsers] = useState<User[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadingTasks, setLoadingTasks] = useState(true);
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Task | "new">();
  const [selected, setSelected] = useState<Task>();
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const tasks = useBoard(s => s.tasks);
  const session = useBoard(s => s.session);
  const readOnly = !project || Boolean(project.archivedAt);
  const isOwner = Boolean(project && session && project.ownerId === session.employeeId);
  const canManage = isOwner && !readOnly;
  const canReview = isOwner;
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    api<Project>(`/projects/${id}`, "GET", undefined, controller.signal).then(setProject).catch(() => {});
    return () => controller.abort();
  }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    api<User[]>("/users", "GET", undefined, controller.signal).then(setUsers)
      .catch(error => { if (!controller.signal.aborted) notify(error); });
    return () => controller.abort();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    const { setTasks } = useBoard.getState();
    setLoadingTasks(true);
    setTasks([]);
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) query.set("search", search);
    api<Page<Task>>(`/projects/${id}/tasks?${query}`, "GET", undefined, controller.signal)
      .then(result => { setTasks(result.items); setTotal(result.total); })
      .catch(() => {})
      .finally(() => { if (!controller.signal.aborted) setLoadingTasks(false); });
    return () => controller.abort();
  }, [id, page, search, revision]);
  async function move(task: Task, status: string) {
    useBoard.getState().setTaskStatus(task.id, status);
    try {
      await api(`/tasks/${task.id}`, "PATCH", { status });
      refresh();
    } catch (error) {
      notify(error);
      refresh();
    }
  }
  async function setArchived(archived: boolean) {
    setArchiving(true);
    try {
      const result = await api<Project>(`/projects/${id}/${archived ? "archive" : "unarchive"}`, "POST");
      setProject(result);
      setConfirmArchive(false);
      if (archived) setEditor(undefined);
      refresh();
    } catch (error) {
      notify(error);
    } finally {
      setArchiving(false);
    }
  }
  return <><Link className="link text-sm" href="/projects">← Projects</Link>
    <div className="row justify-between"><div className="row"><h1>{project?.name || "Project"}</h1>
        {readOnly && <Badge variant="secondary">Archived</Badge>}</div>
      {canReview && project && <div className="row flex-wrap">
        {!readOnly && <>
          <BoardAction kind="rename" project={project} saved={setProject} />
          <BoardAction kind="deleteProject" project={project} />
        </>}
        {readOnly
        ? <Button variant="outline" disabled={archiving} onClick={() => setArchived(false)}>Unarchive</Button>
        : <Button variant="outline" disabled={archiving} onClick={() => setConfirmArchive(true)}>Archive</Button>}
      </div>}
    </div>
    {readOnly && project?.archivedAt && <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      Archived on {new Date(project.archivedAt).toLocaleString()}. This project is read-only until you unarchive it.</div>}
    {project && !isOwner && <p className="text-sm text-slate-500">Showing tasks assigned to you in this project.</p>}
    <Card><div className="row justify-between"><h2>Tasks</h2>
        {canManage && <Button onClick={() => setEditor("new")}>New task</Button>}</div>
      <Input aria-label="Search tasks" placeholder="Search tasks by title" maxLength={200} value={search}
        onChange={e => { setSearch(e.target.value); setPage(1); }} />
      {loadingTasks ? <p className="text-sm text-slate-500">Loading tasks…</p>
        : tasks.length === 0 ? <EmptyState
          title={search ? "No tasks match your search" : readOnly ? "No tasks in this project" : "No tasks yet"}
          description={search ? "Try a different title or clear the search to see all tasks."
            : readOnly ? "This archived project has no tasks."
              : !isOwner ? "No tasks are assigned to you in this project."
                : "Create the first task to start tracking work and time."}
          action={search ? <Button size="sm" variant="outline" onClick={() => { setSearch(""); setPage(1); }}>
            Clear search</Button> : undefined} />
          : <Table heads={["Task", "Status", "Priority", "Assignee", "Actions"]}>{tasks.map(task => <tr key={task.id}>
            <td><button className="link text-left" onClick={() => setSelected(task)}>{task.title}</button></td>
            <td><Badge>{task.status.replaceAll("_", " ")}</Badge></td><td>{task.priority}</td>
            <td><AssigneeCell id={task.assigneeId} users={users} /></td>
            <td>{canManage ? <div className="row">
              <button className="link" onClick={() => setEditor(task)}>Edit</button>
              {canReview && !readOnly && <BoardAction kind="deleteTask" task={task} deleted={() => {
                if (tasks.length === 1 && page > 1) setPage(page - 1);
                refresh();
              }} />}
              {task.status === "todo" && <button className="link" onClick={() => move(task, "in_progress")}>Start</button>}
              {task.status === "in_progress" && <>
                <button className="link" onClick={() => move(task, "done")}>Mark done</button>
                <button className="link" onClick={() => move(task, "todo")}>Return to todo</button>
              </>}
              {task.status === "done" && <button className="link" onClick={() => move(task, "in_progress")}>Reopen</button>}</div>
              : <span className="text-slate-500">—</span>}</td>
          </tr>)}</Table>}
      <div className="row justify-end"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span className="text-sm">Page {page} of {Math.max(1, Math.ceil(total / limit))}</span>
        <Button disabled={page * limit >= total} onClick={() => setPage(page + 1)}>Next</Button></div>
    </Card>
    {selected && <TaskPanel key={selected.id}
      task={tasks.find(task => task.id === selected.id) ?? selected}
      readOnly={readOnly} canReview={canReview}
      close={() => setSelected(undefined)} changed={refresh} />}
    {isOwner && <ProjectTime id={id} revision={revision} />}
    {editor && canManage && <TaskDialog task={editor === "new" ? undefined : editor} projectId={id} users={users}
      saved={refresh} close={() => setEditor(undefined)} />}
    {confirmArchive && <Dialog title="Archive project" close={() => setConfirmArchive(false)}>
      <p className="text-sm text-slate-600">Archived projects become read-only. Unarchive the project to make changes again.</p>
      <div className="row justify-end">
        <Button variant="outline" onClick={() => setConfirmArchive(false)}>Cancel</Button>
        <Button disabled={archiving} onClick={() => setArchived(true)}>Archive project</Button>
      </div>
    </Dialog>}
  </>;
}
