import { readProjectText } from "@/lib/project";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** AGENTS.md – żywa dokumentacja projektu (budowa, format .xdp, IPC, dziennik zmian, audyty). */
export async function GET() {
  const text = await readProjectText("AGENTS.md");
  if (!text) return new Response("Brak AGENTS.md", { status: 404 });
  return new Response(text, { headers: { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" } });
}
