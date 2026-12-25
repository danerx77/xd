import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "XDelta Folder Patcher – Windows, Linux, macOS, Android (Termux)",
  description: "Patche xdelta3 i HDiffPatch dla całych folderów: budowa na Windows (.exe), Linux, macOS oraz tryb konsolowy dla Androida.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body className="bg-slate-950 text-slate-200 antialiased">{children}</body>
    </html>
  );
}
