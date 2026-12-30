"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { useBoard } from "@/lib/store";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = useBoard(s => s.session);
  const [hydrated, setHydrated] = useState(false);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    let active = true;
    Promise.resolve(useBoard.persist.rehydrate())
      .then(() => { if (active) setHydrated(true); })
      .catch(error => {
        console.error("Failed to restore the saved session", error);
        if (active) setHydrated(true);
      });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (hydrated && !session?.token) router.replace("/login");
  }, [hydrated, session, router]);
  useEffect(() => {
    if (!hydrated || !session?.token) return;
    let active = true;
    api<{ id: number; email: string; role: string }>("/auth/me")
      .then(user => { if (active) useBoard.getState().updateSession({ email: user.email, role: user.role, employeeId: user.id }); })
      .catch(error => { if (active && error instanceof ApiError && error.status === 401) useBoard.getState().signOut(); });
    return () => { active = false; };
  }, [hydrated, session?.token, pathname]);
  if (!hydrated || !session?.token) return <main className="p-8">Opening TeamBoard…</main>;
  return <><header className="border-b bg-white"><div className="row mx-auto max-w-6xl px-5 py-4">
    <Link href="/projects" className="mr-5 text-lg font-bold tracking-tight text-teal-900">TeamBoard</Link>
    <nav className="row">{["projects", "attendance"].map(path =>
      <Link key={path} href={"/" + path} aria-current={pathname.startsWith("/" + path) ? "page" : undefined}
        className="rounded px-2 py-1 text-sm capitalize aria-[current=page]:bg-teal-50">{path}</Link>)}</nav>
    <span className="ml-auto text-sm text-slate-500">{session.email}</span>
    <button className="link text-sm" onClick={useBoard.getState().signOut}>Sign out</button>
  </div></header><main className="mx-auto max-w-6xl space-y-6 px-5 py-8">{children}</main></>;
}
