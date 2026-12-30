"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useBoard } from "@/lib/store";
import type { Page, Project, Task } from "@/lib/types";
import { Badge, Button, Card, Input, Table } from "@/components/ui/base";
import { TaskDialog } from "@/components/task-dialog";
import { TaskPanel } from "@/components/task-panel";
import { ProjectTime } from "@/components/project-time";
import { notify } from "@/components/ui/toast";

const limit = 8;
export default function ProjectPage({ params }: { params: { id: string } }) {
  const id = Number(params.id);
  const [name, setName] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<Task | "new">();
  const [selected, setSelected] = useState<Task>();
  const tasks = useBoard(s => s.tasks);
  const refresh = () => setRevision(n => n + 1);
  useEffect(() => {
    const controller = new AbortController();
    api<Project>(`/projects/${id}`, "GET", undefined, controller.signal).then(p => setName(p.name)).catch(() => {});
    return () => controller.abort();
  }, [id]);
  useEffect(() => {
    const controller = new AbortController();
    const { setTasks } = useBoard.getState();
    setTasks([]);
    const query = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) query.set("search", search);
    api<Page<Task>>(`/projects/${id}/tasks?${query}`, "GET", undefined, controller.signal)
      .then(result => { setTasks(result.items); setTotal(result.total); }).catch(() => {});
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
  return <><Link className="link text-sm" href="/projects">← Projects</Link><h1>{name || "Project"}</h1>
    <Card><div className="row justify-between"><h2>Tasks</h2><Button onClick={() => setEditor("new")}>New task</Button></div>
      <Input aria-label="Search tasks" placeholder="Search tasks by title" maxLength={200} value={search}
        onChange={e => { setSearch(e.target.value); setPage(1); }} />
      <Table heads={["Task", "Status", "Priority", "Actions"]}>{tasks.map(task => <tr key={task.id}>
        <td><button className="link text-left" onClick={() => setSelected(task)}>{task.title}</button></td>
        <td><Badge>{task.status.replaceAll("_", " ")}</Badge></td><td>{task.priority}</td>
        <td><div className="row"><button className="link" onClick={() => setEditor(task)}>Edit</button>
          {task.status === "todo" && <button className="link" onClick={() => move(task, "in_progress")}>Start</button>}
          {task.status === "in_progress" && <>
            <button className="link" onClick={() => move(task, "done")}>Mark done</button>
            <button className="link" onClick={() => move(task, "todo")}>Return to todo</button>
          </>}
          {task.status === "done" && <button className="link" onClick={() => move(task, "in_progress")}>Reopen</button>}</div></td>
      </tr>)}</Table>
      <div className="row justify-end"><Button disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
        <span className="text-sm">Page {page} of {Math.max(1, Math.ceil(total / limit))}</span>
        <Button disabled={page * limit >= total} onClick={() => setPage(page + 1)}>Next</Button></div>
    </Card>
    {selected && <TaskPanel key={selected.id} task={selected} close={() => setSelected(undefined)} changed={refresh} />}
    <ProjectTime id={id} revision={revision} />
    {editor && <TaskDialog task={editor === "new" ? undefined : editor} projectId={id} saved={refresh} close={() => setEditor(undefined)} />}
  </>;
}
