import type { Metadata } from "next";
import { Toaster } from "@/components/ui/toast";
import "./globals.css";

export const metadata: Metadata = { title: "TeamBoard", description: "Projects, attendance and time tracking" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}<Toaster /></body></html>;
}
