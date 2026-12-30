"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Card, Table } from "./ui/base";
import { EmptyState } from "./ui/empty-state";

type ProjectSummary = {
  totalLoggedHours: number;
  pendingHours: number;
  perEmployee: { employeeId: number; hours: number }[];
};

async function load(id: number) {
  return api<ProjectSummary>(`/projects/${id}/time-summary`);
}
export function ProjectTime({ id, revision }: { id: number; revision: number }) {
  const [summary, setSummary] = useState<ProjectSummary>();
  useEffect(() => {
    let active = true;
    load(id).then(value => { if (active) setSummary(value); }).catch(() => {});
    return () => { active = false; };
  }, [id, revision]);
  return <Card><div className="row justify-between"><h2>Project time</h2>
    <div className="row">
      <strong>{summary ? summary.totalLoggedHours.toFixed(2) : "—"} h approved</strong>
      <span className="text-sm text-slate-500">{summary ? summary.pendingHours.toFixed(2) : "—"} h pending</span>
    </div></div>
    {!summary ? <p className="text-sm text-slate-500">Loading project time…</p>
      : summary.perEmployee.length === 0 ? <EmptyState title="No approved time yet"
        description="Approved time entries will appear here by employee." />
        : <Table heads={["Employee", "Hours"]}>{summary.perEmployee.map(row =>
          <tr key={row.employeeId}><td>Employee #{row.employeeId}</td><td>{row.hours.toFixed(2)}</td></tr>)}</Table>}
  </Card>;
}
