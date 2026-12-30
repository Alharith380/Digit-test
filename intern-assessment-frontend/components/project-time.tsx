"use client";
import { useEffect, useState } from "react";
import { api, entries, projectTasks } from "@/lib/api";
import { hours } from "@/lib/types";
import { Card, Table } from "./ui/base";

async function load(id: number) {
  const [tasks, summary] = await Promise.all([
    projectTasks(id), api<{ totalLoggedHours: number }>(`/projects/${id}/time-summary`),
  ]);
  const logs = await Promise.all(tasks.map(async task => ({ task, rows: await entries(task.id) })));
  const employees = new Map<number | null, number>();
  for (const { task, rows } of logs) {
    for (const entry of rows) {
      const employee = task.assigneeId;
      employees.set(employee, (employees.get(employee) || 0) + hours(entry.startedAt, entry.endedAt));
    }
  }
  return { total: summary.totalLoggedHours, employees: Array.from(employees) };
}
export function ProjectTime({ id, revision }: { id: number; revision: number }) {
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof load>>>();
  useEffect(() => {
    let active = true;
    load(id).then(value => { if (active) setSummary(value); }).catch(() => {});
    return () => { active = false; };
  }, [id, revision]);
  return <Card><div className="row justify-between"><h2>Project time</h2>
    <strong>{summary?.total.toFixed(2) ?? "—"} h logged</strong></div>
    <Table heads={["Employee", "Hours"]}>{summary?.employees.map(([id, amount]) =>
      <tr key={id ?? "none"}><td>{id ? `Employee #${id}` : "Unassigned"}</td><td>{amount.toFixed(2)}</td></tr>)}</Table>
  </Card>;
}
