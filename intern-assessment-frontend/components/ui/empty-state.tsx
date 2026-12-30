import type { ReactNode } from "react";

export function EmptyState({ title, description, action }: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-stone-300 bg-stone-50/70 px-6 py-10 text-center">
    <div aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-teal-50 text-teal-800">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5">
        <path d="M4 6h16v14H4z" />
        <path d="M8 10h8M8 14h5" />
      </svg>
    </div>
    <p className="font-medium text-slate-800">{title}</p>
    {description && <p className="max-w-md text-sm text-slate-500">{description}</p>}
    {action}
  </div>;
}
