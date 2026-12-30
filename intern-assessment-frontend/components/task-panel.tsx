"use client";
import { useEffect, useState, type FormEvent } from "react";
import { api, entries } from "@/lib/api";
import { useBoard } from "@/lib/store";
import { hours, type Entry, type Summary, type Task } from "@/lib/types";
import { EntryDialog, type EntryInput } from "./entry-dialog";
import { Badge, Button, Card, Table, Textarea } from "./ui/base";
import { EmptyState } from "./ui/empty-state";
import { Dialog } from "./ui/controls";
import { notify } from "./ui/toast";

type Decision = "approved" | "rejected";
function formatElapsed(ms: number) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600).toString().padStart(2, "0");
  const minutes = Math.floor((totalSeconds % 3600) / 60).toString().padStart(2, "0");
  const seconds = (totalSeconds % 60).toString().padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}
function ReviewDialog({ entry, decision, close, save }: {
  entry: Entry; decision: Decision; close: () => void; save: (note: string) => void;
}) {
  const [note, setNote] = useState("");
  function submit(event: FormEvent) {
    event.preventDefault();
    if (decision === "rejected" && !note.trim()) return notify("Enter a rejection reason");
    save(note);
  }
  return <Dialog title={decision === "approved" ? "Approve time entry" : "Reject time entry"} close={close}>
    <form className="grid gap-4" onSubmit={submit}>
      <p className="text-sm text-slate-600">Employee #{entry.employeeId} · {entry.hours.toFixed(2)} h
        · currently {entry.status}</p>
      <label>{decision === "approved" ? "Approval note (optional)" : "Rejection reason"}
        <Textarea required={decision === "rejected"} maxLength={1000} value={note}
          onChange={event => setNote(event.target.value)} />
      </label>
      <div className="row justify-end">
        <Button type="button" variant="outline" onClick={close}>Cancel</Button>
        <Button type="submit">{decision === "approved" ? "Approve" : "Reject"}</Button>
      </div>
    </form>
  </Dialog>;
}

export function TaskPanel({ task, readOnly = false, canReview = false, close, changed }: {
  task: Task; readOnly?: boolean; canReview?: boolean; close: () => void; changed: () => void;
}) {
  const [rows, setRows] = useState<Entry[]>([]);
  const [summary, setSummary] = useState<Summary>();
  const [editor, setEditor] = useState<Entry | "new">();
  const [review, setReview] = useState<{ entry: Entry; decision: Decision }>();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const [timerStart, setTimerStart] = useState<string | null>(null);
  const [timerBusy, setTimerBusy] = useState(false);
  const [now, setNow] = useState(0);
  const employeeId = useBoard(s => s.session?.employeeId);
  const description = useBoard(s => s.descriptions[task.id]);
  const timerKey = employeeId != null ? `teamboard:timer:${employeeId}:${task.id}` : null;
  useEffect(() => {
    let active = true;
    Promise.all([entries(task.id), api<Summary>(`/tasks/${task.id}/time-summary`)])
      .then(([list, value]) => { if (active) { setRows(list); setSummary(value); } })
      .catch(notify).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [task.id, revision]);
  useEffect(() => {
    if (!timerKey) { setTimerStart(null); return; }
    const saved = window.localStorage.getItem(timerKey);
    if (saved && Number.isFinite(Date.parse(saved))) {
      setTimerStart(saved);
      setNow(Date.now());
    } else {
      setTimerStart(null);
    }
  }, [timerKey]);
  useEffect(() => {
    if (!timerStart) return;
    setNow(Date.now());
    const handle = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(handle);
  }, [timerStart]);
  const ordered = [...rows].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  const heads = [...(canReview ? ["Employee"] : []), "Started", "Ended", "Hours", "Note", "Status", "Actions"];
  async function save(input: EntryInput) {
    if (readOnly) return;
    const existing = editor === "new" ? undefined : editor;
    const before = rows;
    const draft: Entry = {
      ...input, id: existing?.id ?? -1, taskId: task.id,
      employeeId: existing?.employeeId ?? employeeId!,
      hours: hours(input.startedAt, input.endedAt),
      status: existing ? "pending" : canReview ? "approved" : "pending",
      reviewedBy: null, reviewedAt: null, reviewNote: null,
    };
    setBusy(true);
    setRows(existing ? rows.map(row => row.id === existing.id ? draft : row) : [...rows, draft]);
    setEditor(undefined);
    try {
      if (existing) await api(`/time-entries/${existing.id}`, "PATCH", input);
      else await api(`/tasks/${task.id}/time-entries`, "POST", input);
      setRevision(n => n + 1);
      changed();
    } catch (error) { setRows(before); setBusy(false); notify(error); }
  }
  async function remove(entry: Entry) {
    if (readOnly) return;
    const before = rows;
    setBusy(true);
    setRows(rows.filter(row => row.id !== entry.id));
    try {
      await api(`/time-entries/${entry.id}`, "DELETE");
      setRevision(n => n + 1);
      changed();
    } catch (error) { setRows(before); setBusy(false); notify(error); }
  }
  function startTimer() {
    if (!timerKey || readOnly || timerStart) return;
    const startedAt = new Date().toISOString();
    window.localStorage.setItem(timerKey, startedAt);
    setNow(Date.now());
    setTimerStart(startedAt);
  }
  async function stopTimer() {
    if (!timerKey || !timerStart || readOnly || timerBusy) return;
    const startedAt = timerStart;
    const endedAt = new Date().toISOString();
    const before = rows;
    const input: EntryInput = { startedAt, endedAt, note: "" };
    const draft: Entry = {
      ...input, id: -1, taskId: task.id, employeeId: employeeId!,
      hours: hours(startedAt, endedAt), status: canReview ? "approved" : "pending",
      reviewedBy: null, reviewedAt: null, reviewNote: null,
    };
    setTimerBusy(true);
    setBusy(true);
    setRows([...rows, draft]);
    setTimerStart(null);
    window.localStorage.removeItem(timerKey);
    try {
      await api(`/tasks/${task.id}/time-entries`, "POST", input);
      setRevision(n => n + 1);
      changed();
    } catch (error) {
      setRows(before);
      setBusy(false);
      setTimerStart(startedAt);
      window.localStorage.setItem(timerKey, startedAt);
      notify(error);
    } finally {
      setTimerBusy(false);
    }
  }
  async function decide(decision: Decision, entry: Entry, note: string) {
    const before = rows;
    const reviewNote = note.trim() || null;
    setBusy(true);
    setReview(undefined);
    setRows(rows.map(row => row.id === entry.id ? { ...row, status: decision, reviewNote } : row));
    try {
      await api(`/time-entries/${entry.id}/${decision === "approved" ? "approve" : "reject"}`, "POST",
        reviewNote ? { reviewNote } : {});
      setRevision(n => n + 1);
      changed();
    } catch (error) { setRows(before); setBusy(false); notify(error); }
  }
  return <Card><div className="row justify-between"><h2>{task.title}</h2><button className="link" onClick={close}>Close panel</button></div>
    {description && <p className="whitespace-pre-line text-sm">{description}</p>}
    {summary && <dl className="grid grid-cols-2 gap-3 rounded-lg bg-stone-50 p-4 sm:grid-cols-4">
      {[["Approved", summary.totalLoggedHours], ["Pending", summary.pendingHours],
        ["Estimated", summary.estimatedHours], ["Remaining", summary.remainingHours]].map(([label, amount]) =>
        <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="font-semibold">{amount ?? "—"} h</dd></div>)}
    </dl>}
    <div className="row justify-between"><h2>Time entries</h2>
      {!readOnly && <div className="row">
        {timerStart ? <>
          <span role="timer" aria-label="Running timer"
            className="rounded-md bg-teal-50 px-2.5 py-1 font-mono text-sm font-semibold text-teal-900">
            {formatElapsed(now - Date.parse(timerStart))}
          </span>
          <Button size="sm" variant="outline" disabled={timerBusy || busy} onClick={stopTimer}>
            Stop &amp; save</Button>
        </> : <Button size="sm" variant="outline" disabled={timerBusy || busy} onClick={startTimer}>
          Start timer</Button>}
        <Button disabled={busy || timerBusy} onClick={() => setEditor("new")}>Log time</Button>
      </div>}</div>
    {ordered.length === 0 ? busy ? <p className="text-sm text-slate-500">Loading time entries…</p>
      : <EmptyState title="No time entries yet"
        description={readOnly ? "This task has no time entries." : "Use Log time to record work against this task."} />
      : <Table heads={heads}>{ordered.map((entry, index) => <tr key={entry.id}>
        {canReview && <td>Employee #{entry.employeeId}</td>}
        <td>{new Date(entry.startedAt).toLocaleString()} {index === 0 && <Badge>Latest entry</Badge>}</td>
        <td>{new Date(entry.endedAt).toLocaleString()}</td>
        <td>{hours(entry.startedAt, entry.endedAt).toFixed(2)}</td><td>{entry.note}</td>
        <td><Badge variant={entry.status === "approved" ? "default" : entry.status === "rejected" ? "destructive" : "secondary"}>
          {entry.status[0].toUpperCase() + entry.status.slice(1)}</Badge>
          {entry.reviewNote && <p className="mt-1 text-xs text-slate-500">
            {entry.status === "rejected" ? "Reason" : "Review note"}: {entry.reviewNote}</p>}</td>
        <td>{readOnly ? <span className="text-slate-500">—</span> : <div className="row flex-wrap">
          {entry.employeeId === employeeId && (entry.status === "approved"
            ? <span className="text-slate-500">Locked</span>
            : <>
              <button disabled={busy} className="link" onClick={() => setEditor(entry)}>Edit</button>
              <button disabled={busy} className="link" onClick={() => remove(entry)}>Delete</button>
            </>)}
          {canReview && <>
            <button disabled={busy} className="link" onClick={() => setReview({ entry, decision: "approved" })}>Approve</button>
            <button disabled={busy} className="link" onClick={() => setReview({ entry, decision: "rejected" })}>Reject</button>
          </>}
          {entry.employeeId !== employeeId && !canReview && <span className="text-slate-500">—</span>}
        </div>}</td>
      </tr>)}</Table>}
    {editor && !readOnly && <EntryDialog entry={editor === "new" ? undefined : editor} close={() => setEditor(undefined)} save={save} />}
    {review && <ReviewDialog entry={review.entry} decision={review.decision}
      close={() => setReview(undefined)} save={note => decide(review.decision, review.entry, note)} />}
  </Card>;
}
