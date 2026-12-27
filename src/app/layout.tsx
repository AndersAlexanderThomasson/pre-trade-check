import type { Metadata, Viewport } from "next";
import { AppShell } from "@/components/AppShell";
import { withBasePath } from "@/lib/paths";
import "./globals.css";

export const metadata: Metadata = {
  title: "Projekt Unterbewusstsein – Pre-Trade Check",
  description: "Physiologischer und mentaler Pre-Trade Check für Swing-Trader.",
  applicationName: "Pre-Trade Check",
  manifest: withBasePath("/manifest.json"),
  appleWebApp: {
    capable: true,
    title: "Pre-Trade Check",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0f14",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="de-DE">
      <head>
        <link rel="apple-touch-icon" href={withBasePath("/icons/icon-192.png")} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
