"use client";
import { useEffect, useState } from "react";
import { api, attendance } from "@/lib/api";
import { hours, localDay } from "@/lib/types";
import { Button, Card, Input, Table } from "./ui/base";
import { notify } from "./ui/toast";

type RecordRow = Awaited<ReturnType<typeof attendance>>[number];
type MonthSummary = { month: string; daysWorked: number; totalHours: number; overtimeHours: number };
function rowHours(row: RecordRow) {
  return row.clockOut ? hours(row.clockIn, row.clockOut) : null;
}
function Records({ rows, team = false }: { rows: RecordRow[]; team?: boolean }) {
  const heads = [...(team ? ["Employee"] : []), "Date", "Clock in", "Clock out", "Hours"];
  return <Table heads={heads}>{rows.map(row => <tr key={row.id}>
    {team && <td>Employee #{row.employeeId}</td>}<td>{row.workDate}</td>
    <td>{new Date(row.clockIn).toLocaleTimeString()}</td>
    <td>{row.clockOut ? new Date(row.clockOut).toLocaleTimeString() : "Open"}</td>
    <td>{rowHours(row)?.toFixed(2) ?? "—"}</td>
  </tr>)}</Table>;
}
function useRecords(path: string, revision = 0) {
  const [rows, setRows] = useState<RecordRow[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    attendance(path).then(value => { if (active) setRows(value); })
      .catch(error => { if (active) { setRows([]); notify(error); } })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [path, revision]);
  return { rows, loading };
}
export function MyAttendance() {
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [month, setMonth] = useState(() => localDay(new Date()).slice(0, 7));
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const { rows: records, loading } = useRecords("/attendance/me", revision);
  const filtered = useRecords("/attendance/me?" + params, revision);
  const [summary, setSummary] = useState<MonthSummary>();
  useEffect(() => {
    let active = true;
    api<MonthSummary>("/attendance/summary?month=" + month)
      .then(value => { if (active) setSummary(value); })
      .catch(error => { if (active) { setSummary(undefined); notify(error); } });
    return () => { active = false; };
  }, [month, revision]);
  const lastRecord = records[0];
  const open = lastRecord?.clockOut === null;
  async function clock(action: string) {
    setBusy(true);
    try { await api("/attendance/" + action, "POST"); setRevision(n => n + 1); }
    catch (error) { notify(error); } finally { setBusy(false); }
  }
  return <div className="space-y-5"><Card><div className="row justify-between"><h2>My records</h2>
    <div className="row"><Button disabled={busy || loading || open} onClick={() => clock("clock-in")}>Clock In</Button>
      <Button disabled={busy || loading || !open} onClick={() => clock("clock-out")}>Clock Out</Button></div></div>
    <div className="row"><label>From<Input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} /></label>
      <label>To<Input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} /></label></div>
    {filtered.loading ? <p>Loading records…</p> : <Records rows={filtered.rows} />}
  </Card><Card><div className="row justify-between"><h2>Monthly summary</h2>
    <Input aria-label="Summary month" className="field w-auto" type="month" value={month} onChange={e => { if (e.target.value) setMonth(e.target.value); }} /></div>
    <div className="row"><strong>{summary ? summary.totalHours.toFixed(2) : "—"} hours</strong>
      <span>{summary?.daysWorked ?? "—"} days worked</span>
      <span>{summary ? summary.overtimeHours.toFixed(2) : "—"} overtime</span></div>
  </Card></div>;
}
export function TeamAttendance() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const { rows, loading } = useRecords("/attendance/team?date=" + date);
  return <Card><div className="row justify-between"><h2>Team records</h2>
    <label>Work date<Input type="date" value={date} onChange={e => { if (e.target.value) setDate(e.target.value); }} /></label></div>
    {loading ? <p>Loading records…</p> : <Records rows={rows} team />}
  </Card>;
}
