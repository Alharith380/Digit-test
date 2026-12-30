"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Task } from "./types";

type Session = { token: string; email: string; role: string; employeeId: number };
function initialSession(): Session | null {
  if (typeof window === "undefined") return null;
  try {
    return JSON.parse(localStorage.getItem("teamboard") || "{}").state?.session ?? null;
  } catch {
    return null;
  }
}
interface Board {
  session: Session | null;
  tab: string;
  tasks: Task[];
  descriptions: Record<number, string>;
  signIn: (session: Session) => void;
  updateSession: (patch: Pick<Session, "email" | "role" | "employeeId">) => void;
  signOut: () => void;
  selectTab: (tab: string) => void;
  setTasks: (tasks: Task[]) => void;
  setTaskStatus: (id: number, status: string) => void;
  describe: (id: number, description: string) => void;
}
export const useBoard = create<Board>()(
  persist(
    (set) => ({
      session: initialSession(),
      tab: "mine",
      tasks: [],
      descriptions: {},
      signIn: (session) => set({ session }),
      updateSession: (patch) => set((s) => (s.session ? { session: { ...s.session, ...patch } } : {})),
      signOut: () => set({ session: null, tasks: [], tab: "mine" }),
      selectTab: (tab) => set({ tab }),
      setTasks: (tasks) => set({ tasks }),
      setTaskStatus: (id, status) =>
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, status } : t)) })),
      describe: (id, description) => set((s) => ({ descriptions: { ...s.descriptions, [id]: description } })),
    }),
    {
      name: "teamboard",
      partialize: ({ session, tab, descriptions }) => ({ session, tab, descriptions }),
    },
  ),
);
