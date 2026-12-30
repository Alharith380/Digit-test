"use client";
import { BoardAction } from "@/components/board-actions";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";
import { Badge, Button, Card } from "@/components/ui/base";
import { EmptyState } from "@/components/ui/empty-state";
import { notify } from "@/components/ui/toast";

export default function Projects() {
  const [view, setView] = useState<"active" | "archived">("active");
  const [projects, setProjects] = useState<Project[]>();
  useEffect(() => {
    const controller = new AbortController();
    setProjects(undefined);
    api<Project[]>(view === "archived" ? "/projects?archived=true" : "/projects", "GET", undefined, controller.signal)
      .then(setProjects)
      .catch(error => { if (!controller.signal.aborted) notify(error); });
    return () => controller.abort();
  }, [view]);
  return <><div className="row justify-between"><h1>Projects</h1>
      <div className="row gap-2">
        <Button variant={view === "active" ? "default" : "outline"} size="sm" onClick={() => setView("active")}>Active</Button>
        <Button variant={view === "archived" ? "default" : "outline"} size="sm" onClick={() => setView("archived")}>Archived</Button>
        <BoardAction kind="create" />
      </div>
    </div>
    {!projects && <p>Loading projects…</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{projects?.map(project =>
      <Link href={`/projects/${project.id}`} key={project.id} className="rounded-xl hover:shadow-md">
        <Card><div className="row justify-between"><h2>{project.name}</h2>
            {project.archivedAt && <Badge variant="secondary">Archived</Badge>}</div>
          <p className="text-sm text-slate-500">{project.taskCount} tasks</p>
          {project.archivedAt && <p className="text-xs text-slate-500">Archived {new Date(project.archivedAt).toLocaleString()}</p>}
        </Card>
      </Link>)}</div>
    {projects?.length === 0 && <EmptyState
      title={view === "archived" ? "No archived projects" : "No active projects"}
      description={view === "archived"
        ? "Archived projects you own or have tasks assigned to will appear here."
        : "Projects you own or have tasks assigned to will appear here."} />}
  </>;
}
