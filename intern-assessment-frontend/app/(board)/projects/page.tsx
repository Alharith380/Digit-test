"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { Project } from "@/lib/types";
import { Card } from "@/components/ui/base";
import { notify } from "@/components/ui/toast";

export default function Projects() {
  const [projects, setProjects] = useState<Project[]>();
  useEffect(() => { api<Project[]>("/projects").then(setProjects).catch(notify); }, []);
  return <><h1>Projects</h1>{!projects && <p>Loading projects…</p>}
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{projects?.map(project =>
      <Link href={`/projects/${project.id}`} key={project.id} className="rounded-xl hover:shadow-md">
        <Card><h2>{project.name}</h2><p className="text-sm text-slate-500">{project.taskCount} tasks</p></Card>
      </Link>)}</div></>;
}
