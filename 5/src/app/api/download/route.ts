import { buildProjectZip, readProjectVersion } from "@/lib/project";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Pobranie całego projektu (kod źródłowy, skrypty .bat, AGENTS.md) jako ZIP. */
export async function GET() {
  const [buf, version] = await Promise.all([buildProjectZip(), readProjectVersion()]);
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="xdelta-folder-patcher-${version}-src.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
