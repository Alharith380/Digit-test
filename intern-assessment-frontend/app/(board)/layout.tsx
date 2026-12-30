"use client";
import Link from "next/link";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, ApiError } from "@/lib/api";
import { useBoard } from "@/lib/store";

export default function ProtectedLayout({ children }: { children: React.ReactNode }) {
  const session = useBoard(s => s.session);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => { if (!session?.token) router.replace("/login"); }, [session, router]);
  useEffect(() => {
    if (!session?.token) return;
    let active = true;
    api<{ id: number; email: string; role: string }>("/auth/me")
      .then(user => { if (active) useBoard.getState().updateSession({ email: user.email, role: user.role, employeeId: user.id }); })
      .catch(error => { if (active && error instanceof ApiError && error.status === 401) useBoard.getState().signOut(); });
    return () => { active = false; };
  }, [session?.token, pathname]);
  if (!session?.token) return <main className="p-8">Opening TeamBoard…</main>;
  return <><header className="border-b bg-white"><div className="row mx-auto max-w-6xl px-5 py-4">
    <Link href="/projects" className="mr-5 text-lg font-bold tracking-tight text-teal-900">TeamBoard</Link>
    <nav className="row">{["projects", "attendance"].map(path =>
      <Link key={path} href={"/" + path} aria-current={pathname.startsWith("/" + path) ? "page" : undefined}
        className="rounded px-2 py-1 text-sm capitalize aria-[current=page]:bg-teal-50">{path}</Link>)}</nav>
    <span className="ml-auto text-sm text-slate-500">{session.email}</span>
    <button className="link text-sm" onClick={useBoard.getState().signOut}>Sign out</button>
  </div></header><main className="mx-auto max-w-6xl space-y-6 px-5 py-8">{children}</main></>;
}
