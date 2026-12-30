"use client";
import { useEffect, useState, type FormEvent } from "react";
import { api, attendance } from "@/lib/api";
import { hours, localDay, type AttendanceCorrection } from "@/lib/types";
import { Badge, Button, Card, Input, Table, Textarea } from "./ui/base";
import { EmptyState } from "./ui/empty-state";
import { Dialog } from "./ui/controls";
import { notify } from "./ui/toast";

type RecordRow = Awaited<ReturnType<typeof attendance>>[number];
type MonthSummary = { month: string; daysWorked: number; totalHours: number; overtimeHours: number };
function rowHours(row: RecordRow) {
  return row.clockOut ? hours(row.clockIn, row.clockOut) : null;
}
function latestCorrection(row: RecordRow): AttendanceCorrection | undefined {
  return (row.corrections ?? []).reduce<AttendanceCorrection | undefined>(
    (latest, correction) => (!latest || correction.id > latest.id ? correction : latest), undefined);
}
function Records({ rows, team = false, onCorrect, emptyTitle, emptyDescription }: {
  rows: RecordRow[]; team?: boolean; onCorrect?: (row: RecordRow) => void;
  emptyTitle: string; emptyDescription: string;
}) {
  const heads = [...(team ? ["Employee"] : []), "Date", "Clock in", "Clock out", "Hours",
    ...(onCorrect ? ["Actions"] : [])];
  if (rows.length === 0) return <EmptyState title={emptyTitle} description={emptyDescription} />;
  return <Table heads={heads}>{rows.map(row => {
    const correction = latestCorrection(row);
    return <tr key={row.id}>
      {team && <td>Employee #{row.employeeId}</td>}<td>{row.workDate}</td>
      <td>{new Date(row.clockIn).toLocaleTimeString()}</td>
      <td><div className="row"><span>{row.clockOut ? new Date(row.clockOut).toLocaleTimeString() : "Open"}</span>
          {correction && <Badge variant="secondary">Corrected</Badge>}</div>
        {correction && <p className="mt-1 text-xs text-slate-500">
          Original clock out: {correction.oldClockOut ? new Date(correction.oldClockOut).toLocaleTimeString() : "Open"}
          <br />Reason: {correction.reason}</p>}</td>
      <td>{rowHours(row)?.toFixed(2) ?? "—"}</td>
      {onCorrect && <td><Button size="sm" variant="outline" onClick={() => onCorrect(row)}>Correct</Button></td>}
    </tr>;
  })}</Table>;
}
function localInput(iso?: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
function CorrectionDialog({ row, close, saved }: {
  row: RecordRow; close: () => void; saved: () => void;
}) {
  const [clockOut, setClockOut] = useState(localInput(row.clockOut ?? new Date().toISOString()));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason.trim()) return notify("Enter a correction reason");
    setBusy(true);
    try {
      await api(`/attendance/${row.id}/corrections`, "POST", {
        clockOut: new Date(clockOut).toISOString(),
        reason: reason.trim(),
      });
      saved();
      close();
    } catch (error) {
      notify(error);
    } finally {
      setBusy(false);
    }
  }
  return <Dialog title="Correct clock out" close={close}>
    <form className="grid gap-4" onSubmit={submit}>
      <p className="text-sm text-slate-600">Employee #{row.employeeId} · {row.workDate}
        {!row.clockOut && " · currently open"}</p>
      <label>Clock out
        <Input type="datetime-local" step="1" required value={clockOut}
          onChange={event => setClockOut(event.target.value)} />
      </label>
      <label>Reason
        <Textarea required maxLength={1000} value={reason}
          onChange={event => setReason(event.target.value)} />
      </label>
      <div className="row justify-end">
        <Button type="button" variant="outline" onClick={close}>Cancel</Button>
        <Button type="submit" disabled={busy}>Save correction</Button>
      </div>
    </form>
  </Dialog>;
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
    {filtered.loading ? <p>Loading records…</p> : <Records rows={filtered.rows}
      emptyTitle={from || to ? "No matching records" : "No attendance yet"}
      emptyDescription={from || to ? "Try widening or clearing the date range."
        : "Clock in to start your first attendance record."} />}
  </Card><Card><div className="row justify-between"><h2>Monthly summary</h2>
    <Input aria-label="Summary month" className="field w-auto" type="month" value={month} onChange={e => { if (e.target.value) setMonth(e.target.value); }} /></div>
    <div className="row"><strong>{summary ? summary.totalHours.toFixed(2) : "—"} hours</strong>
      <span>{summary?.daysWorked ?? "—"} days worked</span>
      <span>{summary ? summary.overtimeHours.toFixed(2) : "—"} overtime</span></div>
  </Card></div>;
}
export function TeamAttendance() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState<RecordRow>();
  const { rows, loading } = useRecords("/attendance/team?date=" + date, revision);
  return <><Card><div className="row justify-between"><h2>Team records</h2>
    <label>Work date<Input type="date" value={date} onChange={e => { if (e.target.value) setDate(e.target.value); }} /></label></div>
    {loading ? <p>Loading records…</p> : <Records rows={rows} team onCorrect={setEditing}
      emptyTitle="No team records" emptyDescription="No attendance records were found for the selected date." />}
  </Card>
    {editing && <CorrectionDialog row={editing} close={() => setEditing(undefined)}
      saved={() => setRevision(n => n + 1)} />}</>;
}
