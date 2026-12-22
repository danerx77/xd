import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "XDelta Folder Patcher – projekt, dokumentacja, pobieranie",
  description: "Patche xdelta dla całych folderów: pełna wersja (Electron), wersja Lite (WinForms), samodzielne patchery .exe.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pl">
      <body className="bg-slate-950 text-slate-100 antialiased">{children}</body>
    </html>
  );
}
