import { promises as fs } from "node:fs";
import path from "node:path";

/** Program (Electron + React + Lite C#) leży w podfolderze – korzeń piaskownicy to cienka aplikacja webowa (patrz AGENTS.md §14). */
export const PROJECT_DIR = path.join(process.cwd(), "xdelta-patcher");

/** Foldery i pliki, które nie należą do źródeł programu (artefakty budowy, pobrane binarki, zależności). */
const SKIP_DIRS = new Set(["node_modules", "dist", "release", "bin", "obj", ".git", ".next"]);
const SKIP_FILES = new Set([".DS_Store", "Thumbs.db"]);

export type ProjectFile = { path: string; size: number; executable: boolean };

const EXECUTABLE = (rel: string) => /\.sh$/.test(rel) || rel === "xdp" || rel === "scripts/xdp-cli.cjs";

async function walk(dir: string, rel: string, out: ProjectFile[]): Promise<void> {
  let entries;
  try {
    entries = await fs.readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      await walk(path.join(dir, e.name), r, out);
    } else if (e.isFile() && !SKIP_FILES.has(e.name)) {
      const st = await fs.stat(path.join(dir, e.name));
      out.push({ path: r, size: st.size, executable: EXECUTABLE(r) });
    }
  }
}

export async function listProjectFiles(): Promise<ProjectFile[]> {
  const out: ProjectFile[] = [];
  await walk(PROJECT_DIR, "", out);
  return out;
}

export async function readProjectText(rel: string): Promise<string> {
  try {
    return await fs.readFile(path.join(PROJECT_DIR, rel), "utf8");
  } catch {
    return "";
  }
}

export async function readProjectBuffer(rel: string): Promise<Buffer> {
  return fs.readFile(path.join(PROJECT_DIR, rel));
}

export async function projectVersion(): Promise<string> {
  const v = (await readProjectText("VERSION")).trim();
  return /^\d+\.\d+\.\d+/.test(v) ? v : "?";
}

export function formatSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
