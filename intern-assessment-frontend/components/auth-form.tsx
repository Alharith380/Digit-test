"use client";
import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useBoard } from "@/lib/store";
import { Button, Card, Input } from "./ui/base";
import { notify } from "./ui/toast";

export function AuthForm({ register = false }: { register?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email")).trim();
    const credentials = { email, password: form.get("password") };
    setBusy(true);
    try {
      if (register) await api("/auth/register", "POST", credentials);
      const { accessToken } = await api<{ accessToken: string }>("/auth/login", "POST", credentials);
      const claims = JSON.parse(atob(accessToken.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      useBoard.getState().signIn({ email, token: accessToken, role: claims.role, employeeId: claims.sub });
      router.replace("/projects");
    } catch (error) { notify(error); } finally { setBusy(false); }
  }
  return <main className="mx-auto grid min-h-screen max-w-sm content-center gap-6 px-4">
    <strong className="text-xl tracking-tight text-teal-900">TeamBoard</strong>
    <Card><h1>{register ? "Create account" : "Sign in"}</h1>
      <form className="grid gap-4" onSubmit={submit}>
        <label>Email<Input name="email" type="email" autoComplete="email" required /></label>
        <label>Password<Input name="password" type="password" autoComplete={register ? "new-password" : "current-password"} minLength={8} maxLength={72} required /></label>
        <Button type="submit" disabled={busy}>{register ? "Create account" : "Sign in"}</Button>
      </form>
      <Link className="link text-sm" href={register ? "/login" : "/register"}>{register ? "Back to sign in" : "Create an account"}</Link>
    </Card>
  </main>;
}
