import { FileArchive, FileCog } from "lucide-react";
import { cn } from "@/utils/cn";
import { useEngine } from "@/lib/engine";
import { ui } from "@/lib/brand";

export type ApplySource = "xdp" | "hdiff";

/**
 * (1.14.0) Przełącznik w zakładce „Zastosuj”: patch .xdp / .exe (pełny opis folderów, sumy, struktura)
 * albo SAM plik .hdiff HDiffPatch (bez .xdp – hpatchz).
 */
export function SourceSwitch({ value, onChange, disabled }: { value: ApplySource; onChange: (v: ApplySource) => void; disabled?: boolean }) {
  const { flavor } = useEngine();
  const u = (t: string) => ui(flavor, t);
  const items: { id: ApplySource; title: string; text: string; Icon: typeof FileArchive }[] = [
    { id: "xdp", title: "Patch .xdp / .exe", text: "Patch z tego programu: foldery, struktura, sumy kontrolne", Icon: FileArchive },
    { id: "hdiff", title: "Sam plik .hdiff", text: "Delta HDiffPatch bez .xdp: plik, folder w jednym pliku albo folder z wieloma .hdiff", Icon: FileCog },
  ];
  return (
    <div className="grid gap-2 sm:grid-cols-2" role="tablist" aria-label="Co chcesz zastosować">
      {items.map(({ id, title, text, Icon }) => (
        <button
          key={id}
          type="button"
          role="tab"
          aria-selected={value === id}
          disabled={disabled}
          onClick={() => onChange(id)}
          className={cn(
            "flex items-start gap-3 rounded-xl border px-4 py-3 text-left transition disabled:opacity-60",
            value === id ? "border-violet-400/50 bg-violet-500/15" : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/5"
          )}
        >
          <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", value === id ? "text-violet-200" : "text-slate-500")} />
          <span className="min-w-0">
            <span className={cn("block text-sm font-semibold", value === id ? "text-violet-100" : "text-slate-300")}>{u(title)}</span>
            <span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{u(text)}</span>
          </span>
        </button>
      ))}
    </div>
  );
}
