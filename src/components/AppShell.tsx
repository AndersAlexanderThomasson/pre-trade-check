"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { withBasePath } from "@/lib/paths";

const LINKS = [
  { href: "/", label: "Start", ico: "●" },
  { href: "/check-in", label: "Check-in", ico: "◉" },
  { href: "/journal", label: "Journal", ico: "☰" },
  { href: "/auswertung", label: "Muster", ico: "▦" },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  useEffect(() => {
    if (window.Capacitor?.isNativePlatform?.()) return;
    if (!("serviceWorker" in navigator)) return;
    const swUrl = withBasePath("/sw.js");
    const scope = `${withBasePath("/")}`;
    navigator.serviceWorker.register(swUrl, { scope }).catch(() => undefined);
  }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <strong>Projekt Unterbewusstsein</strong>
          <span>Pre-Trade Check</span>
        </div>
        <Link href="/baseline" className="chip">
          Baseline
        </Link>
      </header>
      <main className="main">{children}</main>
      <nav className="nav">
        {LINKS.map((link) => {
          const active = link.href === "/" ? pathname === "/" : pathname.startsWith(link.href);
          return (
            <Link key={link.href} href={link.href} className={active ? "active" : ""}>
              <span className="ico">{link.ico}</span>
              {link.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
