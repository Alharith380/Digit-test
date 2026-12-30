"use client";
import * as D from "@radix-ui/react-dialog";
import * as S from "@radix-ui/react-select";
import * as T from "@radix-ui/react-tabs";

export const Tabs = T.Root;
export const TabsList = T.List;
export const TabsTrigger = T.Trigger;
export const TabsContent = T.Content;

export function Dialog({ title, close, children }: {
  title: string; close: () => void; children: React.ReactNode;
}) {
  return <D.Root open onOpenChange={open => { if (!open) close(); }}>
    <D.Portal><D.Overlay className="fixed inset-0 z-30 bg-slate-950/40" />
      <D.Content aria-describedby={undefined} className="fixed left-1/2 top-1/2 z-40 max-h-[92dvh] w-[min(94vw,30rem)] -translate-x-1/2 -translate-y-1/2 space-y-5 overflow-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="row justify-between"><D.Title>{title}</D.Title><D.Close aria-label="Close dialog">✕</D.Close></div>
        {children}
      </D.Content>
    </D.Portal>
  </D.Root>;
}
type SelectOption = string | { value: string; label: string };
export function Select({ label, value, options, change }: {
  label: string; value: string; options: SelectOption[]; change: (value: string) => void;
}) {
  const items = options.map(option => typeof option === "string"
    ? { value: option, label: option.replaceAll("_", " ") } : option);
  return <div className="grid gap-1.5 text-sm font-medium"><span>{label}</span>
    <S.Root value={value} onValueChange={change}><S.Trigger aria-label={label} className="field row justify-between">
      <S.Value /><S.Icon>⌄</S.Icon></S.Trigger>
      <S.Portal><S.Content position="popper" className="z-50 min-w-[var(--radix-select-trigger-width)] rounded-md border bg-white p-1 shadow-lg">
        <S.Viewport>{items.map(option => <S.Item key={option.value} value={option.value} className="cursor-pointer rounded px-3 py-2 text-sm outline-none data-[highlighted]:bg-teal-50">
          <S.ItemText>{option.label}</S.ItemText>
        </S.Item>)}</S.Viewport>
      </S.Content></S.Portal>
    </S.Root>
  </div>;
}
