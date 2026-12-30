"use client";
import { useEffect, useState } from "react";
import { api, entries } from "@/lib/api";
import { useBoard } from "@/lib/store";
import { hours, type Entry, type Summary, type Task } from "@/lib/types";
import { EntryDialog, type EntryInput } from "./entry-dialog";
import { Badge, Button, Card, Table } from "./ui/base";
import { notify } from "./ui/toast";

export function TaskPanel({ task, readOnly = false, close, changed }: {
  task: Task; readOnly?: boolean; close: () => void; changed: () => void;
}) {
  const [rows, setRows] = useState<Entry[]>([]);
  const [summary, setSummary] = useState<Summary>();
  const [editor, setEditor] = useState<Entry | "new">();
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(true);
  const description = useBoard(s => s.descriptions[task.id]);
  useEffect(() => {
    let active = true;
    Promise.all([entries(task.id), api<Summary>(`/tasks/${task.id}/time-summary`)])
      .then(([list, value]) => { if (active) { setRows(list); setSummary(value); } })
      .catch(notify).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [task.id, revision]);
  const ordered = [...rows].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt));
  async function save(input: EntryInput) {
    if (readOnly) return;
    const existing = editor === "new" ? undefined : editor;
    const before = rows;
    const draft: Entry = { ...input, id: existing?.id ?? -1,
      employeeId: useBoard.getState().session!.employeeId };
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
    try { await api(`/time-entries/${entry.id}`, "DELETE"); changed(); }
    catch (error) { setRows(before); notify(error); }
    finally { setBusy(false); }
  }
  return <Card><div className="row justify-between"><h2>{task.title}</h2><button className="link" onClick={close}>Close panel</button></div>
    {description && <p className="whitespace-pre-line text-sm">{description}</p>}
    {summary && <dl className="grid grid-cols-3 gap-3 rounded-lg bg-stone-50 p-4">
      {[["Logged", summary.totalLoggedHours], ["Estimated", summary.estimatedHours],
        ["Remaining", summary.remainingHours]].map(([label, amount]) =>
        <div key={label}><dt className="text-xs text-slate-500">{label}</dt><dd className="font-semibold">{amount ?? "—"} h</dd></div>)}
    </dl>}
    <div className="row justify-between"><h2>Time entries</h2>
      {!readOnly && <Button disabled={busy} onClick={() => setEditor("new")}>Log time</Button>}</div>
    <Table heads={["Started", "Ended", "Hours", "Note", "Actions"]}>{ordered.map((entry, index) => <tr key={entry.id}>
      <td>{new Date(entry.startedAt).toLocaleString()} {index === 0 && <Badge>Latest entry</Badge>}</td>
      <td>{new Date(entry.endedAt).toLocaleString()}</td><td>{hours(entry.startedAt, entry.endedAt).toFixed(2)}</td><td>{entry.note}</td>
      <td>{readOnly ? <span className="text-slate-500">—</span> : <div className="row">
        <button disabled={busy} className="link" onClick={() => setEditor(entry)}>Edit</button>
        <button disabled={busy} className="link" onClick={() => remove(entry)}>Delete</button></div>}</td>
    </tr>)}</Table>
    {editor && !readOnly && <EntryDialog entry={editor === "new" ? undefined : editor} close={() => setEditor(undefined)} save={save} />}
  </Card>;
}
