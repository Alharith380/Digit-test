"use client";
import { useState, type FormEvent } from "react";
import type { Entry } from "@/lib/types";
import { Dialog } from "./ui/controls";
import { Button, Input, Textarea } from "./ui/base";

export type EntryInput = { startedAt: string; endedAt: string; note: string };
function localInput(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}
export function EntryDialog({
  entry,
  close,
  save,
}: {
  entry?: Entry;
  close: () => void;
  save: (input: EntryInput) => void;
}) {
  const [start, setStart] = useState(localInput(entry?.startedAt));
  const [end, setEnd] = useState(localInput(entry?.endedAt));
  const [note, setNote] = useState(entry?.note ?? "");
  const elapsed = (Date.parse(end) - Date.parse(start)) / 3600000;
  function submit(event: FormEvent) {
    event.preventDefault();
    save({ startedAt: new Date(start).toISOString(), endedAt: new Date(end).toISOString(), note });
  }
  return (
    <Dialog title={entry ? "Edit time entry" : "Log time"} close={close}>
      <form className="grid gap-4" onSubmit={submit}>
        <label>
          Started at
          <Input
            type="datetime-local"
            step="1"
            required
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label>
          Ended at
          <Input
            type="datetime-local"
            step="1"
            required
            value={end}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
        <label>
          Note
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <p className="text-sm" aria-live="polite">
          Duration: {Number.isFinite(elapsed) ? elapsed.toFixed(2) : "—"} hours
        </p>
        <Button type="submit">Save entry</Button>
      </form>
    </Dialog>
  );
}
