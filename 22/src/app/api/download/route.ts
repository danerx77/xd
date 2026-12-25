import yazl from "yazl";
import { listProjectFiles, projectVersion, readProjectBuffer } from "@/lib/project";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * ZIP całego programu w UKŁADZIE REPOZYTORIUM: build.bat, build.sh, package.json, electron/, lite/, scripts/, src/… leżą w korzeniu archiwum
 * (bez podfolderu `xdelta-patcher/`), więc po rozpakowaniu można od razu uruchomić build.bat / build.sh.
 * Bez node_modules, dist, release, bin (pobierane przez skrypty) i lite/obj. Pliki .sh i `xdp` mają bit wykonywalności; .bat/.cmd/.ps1 – zapis CRLF bez zmian.
 */
export async function GET() {
  const [files, version] = await Promise.all([listProjectFiles(), projectVersion()]);
  const zip = new yazl.ZipFile();
  const mtime = new Date();
  for (const f of files) {
    const data = await readProjectBuffer(f.path);
    zip.addBuffer(data, f.path, { mtime, mode: f.executable ? 0o100755 : 0o100644 });
  }
  zip.addBuffer(Buffer.alloc(0), "bin/.gitkeep", { mtime, mode: 0o100644 });
  zip.end();
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    const out = zip.outputStream as unknown as NodeJS.ReadableStream;
    out.on("data", (c: Buffer) => chunks.push(c));
    out.on("end", () => resolve());
    out.on("error", reject);
  });
  return new Response(new Uint8Array(Buffer.concat(chunks)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="xdelta-folder-patcher-${version}.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
