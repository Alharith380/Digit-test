"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { Task } from "./types";

type Session = { token: string; email: string; role: string; employeeId: number };
interface Board {
  session: Session | null;
  tab: string;
  tasks: Task[];
  signIn: (session: Session) => void;
  updateSession: (patch: Pick<Session, "email" | "role" | "employeeId">) => void;
  signOut: () => void;
  selectTab: (tab: string) => void;
  setTasks: (tasks: Task[]) => void;
  setTaskStatus: (id: number, status: string) => void;
}
export const useBoard = create<Board>()(
  persist(
    (set) => ({
      session: null,
      tab: "mine",
      tasks: [],
      signIn: (session) => set({ session }),
      updateSession: (patch) => set((s) => (s.session ? { session: { ...s.session, ...patch } } : {})),
      signOut: () => set({ session: null, tasks: [], tab: "mine" }),
      selectTab: (tab) => set({ tab }),
      setTasks: (tasks) => set({ tasks }),
      setTaskStatus: (id, status) =>
        set((s) => ({ tasks: s.tasks.map((t) => (t.id === id ? { ...t, status } : t)) })),
    }),
    {
      name: "teamboard",
      partialize: ({ session, tab }) => ({ session, tab }),
      skipHydration: true,
    },
  ),
);
