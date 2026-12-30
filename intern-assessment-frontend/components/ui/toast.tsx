"use client";
import * as T from "@radix-ui/react-toast";
import { create } from "zustand";

const useToast = create<{ message: string; serial: number }>(() => ({ message: "", serial: 0 }));
export function notify(value: unknown) {
  useToast.setState(s => ({ message: value instanceof Error ? value.message : String(value), serial: s.serial + 1 }));
}
export function Toaster() {
  const { message, serial } = useToast();
  return <T.Provider swipeDirection="right">
    {serial > 0 && <T.Root key={serial} defaultOpen className="row rounded-lg border bg-white p-4 shadow-lg">
      <T.Description>{message}</T.Description><T.Close aria-label="Dismiss notification">✕</T.Close>
    </T.Root>}
    <T.Viewport className="fixed bottom-4 right-4 z-50 max-w-[90vw]" />
  </T.Provider>;
}
