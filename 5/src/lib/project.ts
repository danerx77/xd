import { promises as fs } from "fs";
import path from "path";
import JSZip from "jszip";

/** Folder z kodem programu desktopowego (XDelta Folder Patcher) – osobny projekt (Electron + WinForms) obok aplikacji webowej. */
export const PROJECT_DIR = path.join(/*turbopackIgnore: true*/ process.cwd(), "xdelta-patcher");

const SKIP_DIRS = new Set(["node_modules", "dist", "release", "obj", ".git", ".next"]);
const SKIP_FILES = new Set(["xdelta3.exe", "XdpLite.exe", "xdelta3.version"]);

export interface ProjectFile {
  rel: string;
  size: number;
}

/** Rekurencyjna lista plików projektu (bez node_modules, dist, release, binariów pobieranych przez skrypty). */
export async function listProjectFiles(dir = PROJECT_DIR, rel = ""): Promise<ProjectFile[]> {
  const out: ProjectFile[] = [];
  let entries;
  try {
    entries = await fs.readdir(/*turbopackIgnore: true*/ dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (SKIP_DIRS.has(e.name)) continue;
      out.push(...(await listProjectFiles(path.join(dir, e.name), r)));
    } else if (e.isFile()) {
      if (SKIP_FILES.has(e.name)) continue;
      const st = await fs.stat(/*turbopackIgnore: true*/ path.join(dir, e.name));
      out.push({ rel: r, size: st.size });
    }
  }
  return out.sort((a, b) => (a.rel < b.rel ? -1 : 1));
}

export async function readProjectVersion(): Promise<string> {
  try {
    const pj = JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ path.join(PROJECT_DIR, "package.json"), "utf8")) as { version?: string };
    return pj.version ?? "?";
  } catch {
    return "?";
  }
}

export async function readAgents(): Promise<string> {
  try {
    return await fs.readFile(/*turbopackIgnore: true*/ path.join(PROJECT_DIR, "AGENTS.md"), "utf8");
  } catch {
    return "Brak pliku AGENTS.md";
  }
}

/** Buduje archiwum ZIP całego projektu. Pliki .bat/.ps1 są zapisywane bez zmian (CRLF zachowane). */
export async function buildProjectZip(): Promise<Buffer> {
  const zip = new JSZip();
  const files = await listProjectFiles();
  for (const f of files) {
    const data = await fs.readFile(/*turbopackIgnore: true*/ path.join(PROJECT_DIR, ...f.rel.split("/")));
    zip.file(`xdelta-patcher/${f.rel}`, data, { binary: true });
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", compressionOptions: { level: 6 } });
}
