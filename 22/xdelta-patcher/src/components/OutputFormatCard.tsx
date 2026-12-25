import { FileArchive, FileCog, Files, FolderTree, TriangleAlert } from "lucide-react";
import type { BuildOptions, OutputFormat, RawLayout } from "@/lib/types";
import { cn } from "@/utils/cn";
import { useEngine } from "@/lib/engine";
import { ui } from "@/lib/brand";

interface Props {
  options: BuildOptions;
  setOptions: (fn: (o: BuildOptions) => BuildOptions) => void;
  /** wejścia to dwa pojedyncze pliki (tryb pary) */
  pair: boolean;
  /** czy w tym wydaniu jest silnik HDiffPatch */
  hasHdiff: boolean;
  /** rodzaj patcha: 1 = delty, 2 = bez oryginału (pełne kopie), 3 = oryginał inny (pełne kopie + klucz) */
  kind?: 1 | 2 | 3;
  disabled?: boolean;
}

const FORMATS: { id: OutputFormat; title: string; ext: string; text: string }[] = [
  {
    id: "xdp",
    title: "Sam patch .xdp",
    ext: ".xdp",
    text: "Jeden plik patcha: delty + opis folderów, struktura, sumy kontrolne. Działa w tym programie, w wersjach Lite i jako samodzielny .exe.",
  },
  {
    id: "both",
    title: "Patch .xdp + pliki .hdiff",
    ext: ".xdp + .hdiff",
    text: "Patch .xdp jak wyżej, a obok niego czyste pliki HDiffPatch .hdiff – do użycia poza tym programem (hpatchz).",
  },
  {
    id: "hdiff",
    title: "Same pliki .hdiff (bez .xdp)",
    ext: ".hdiff",
    text: "Powstają wyłącznie pliki .hdiff w formacie HDiffPatch – bez kontenera .xdp, bez .exe. Otworzy je to samo hpatchz albo zakładka „Zastosuj”.",
  },
];

/** (1.15.0) opis formatu zależny od rodzaju patcha. */
function formatText(id: OutputFormat, kind: 1 | 2 | 3): string {
  if (kind === 1) return FORMATS.find((f) => f.id === id)!.text;
  const klucz = kind === 3 ? " oraz klucz oryginału (kilka plików, warunek „wszystkie / którykolwiek”)" : "";
  if (id === "xdp") return kind === 3 ? "Jeden plik patcha: pełne kopie zmodyfikowanych plików + opis oryginału (klucz). Działa w tym programie, w Lite i jako .xdp." : "Jeden plik patcha z pełnymi kopiami plików (deflate). Oryginał niepotrzebny.";
  if (id === "both") return `Patch .xdp jak wyżej, a obok pliki .hdiff ze skompresowanymi kopiami (HDiffPatch)${klucz ? " i kluczem w .lock.json" : ""}. Oryginał niepotrzebny do stosowania .hdiff${kind === 3 ? " bez klucza" : ""}.`;
  return `Powstają wyłącznie pliki .hdiff – skompresowane kopie zmodyfikowanych plików (hdiffz względem pustego pliku)${klucz ? ", plus plik klucza .lock.json" : ""}. Bez .xdp, bez .exe.`;
}

/**
 * (1.14.0) „Format wyniku” – wybór między samym .xdp, .xdp + .hdiff i samymi plikami .hdiff (bez .xdp).
 * Wybór .hdiff przełącza silnik na HDiffPatch (xdelta3 nie tworzy plików .hdiff). Dla folderów można wybrać układ plików .hdiff.
 */
export function OutputFormatCard({ options, setOptions, pair, hasHdiff, kind = 1, disabled }: Props) {
  const { flavor } = useEngine();
  const u = (t: string) => ui(flavor, t);
  const copies = kind !== 1; // rodzaje 2 i 3: pliki .hdiff to skompresowane kopie (delta względem pustego pliku)
  const out: OutputFormat = options.output ?? (options.rawHdiff ? "both" : "xdp");
  const layout: RawLayout = options.rawLayout ?? "files";
  const pick = (f: OutputFormat) =>
    setOptions((o) => ({
      ...o,
      output: f,
      rawHdiff: f === "both",
      engine: f === "xdp" ? o.engine : "hdiffpatch",
      makeExe: f === "hdiff" ? false : o.makeExe,
    }));
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
        <FileArchive className="h-3.5 w-3.5 text-emerald-300" />
        Format wyniku
      </div>
      <div className="space-y-1.5">
        {FORMATS.map((f0) => {
          const f = { ...f0, text: formatText(f0.id, kind) };
          const off = disabled || (f.id !== "xdp" && !hasHdiff);
          const on = out === f.id;
          return (
            <button
              key={f.id}
              type="button"
              disabled={off}
              onClick={() => pick(f.id)}
              className={cn(
                "flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left transition disabled:opacity-50",
                on ? "border-emerald-400/50 bg-emerald-500/10" : "border-white/10 bg-white/[0.02] hover:border-white/20 hover:bg-white/5"
              )}
            >
              <span className={cn("mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border", on ? "border-emerald-300 bg-emerald-400" : "border-slate-500")}>
                {on && <span className="h-1.5 w-1.5 rounded-full bg-emerald-950" />}
              </span>
              <span className="min-w-0">
                <span className={cn("flex items-center gap-2 text-xs font-medium", on ? "text-emerald-100" : "text-slate-300")}>
                  {u(f.title)}
                  <span className="rounded border border-white/10 bg-white/5 px-1.5 py-px font-mono text-[10px] text-slate-400">{u(f.ext)}</span>
                </span>
                <span className="mt-0.5 block text-[11px] leading-relaxed text-slate-500">{u(f.text)}</span>
              </span>
            </button>
          );
        })}
      </div>

      {out !== "xdp" && (
        <div className="mt-2 space-y-2 rounded-lg border border-emerald-400/20 bg-emerald-500/5 p-2.5">
          <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-emerald-100/90">
            <FileCog className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            Silnik: HDiffPatch (<span className="font-mono">hdiffz</span>). Wybór formatu .hdiff przełącza silnik delt na HDiffPatch.
          </p>
          {pair ? (
            <p className="text-[11px] leading-relaxed text-slate-400">
              {copies ? (
                <>
                  Dla pojedynczego pliku powstaje jeden plik <span className="font-mono text-slate-300">&lt;nazwa&gt;.hdiff</span> (skompresowana kopia – stosujesz ją bez oryginału).
                </>
              ) : (
                <>
                  Dla pary plików powstaje jeden plik <span className="font-mono text-slate-300">&lt;nazwa&gt;.hdiff</span> (oryginał + .hdiff → nowy plik).
                </>
              )}
            </p>
          ) : copies ? (
            <p className="text-[11px] leading-relaxed text-slate-400">
              Dla folderu powstaje osobny plik <span className="font-mono text-slate-300">&lt;nazwa&gt;-hdiff/&lt;ścieżka&gt;.hdiff</span> dla każdego pliku (skompresowana kopia: <span className="font-mono">hdiffz "" nowy delta.hdiff</span>).
              {kind === 3 && (
                <>
                  {" "}Klucz oryginału leży obok: <span className="font-mono text-slate-300">_original.lock.json</span> (albo <span className="font-mono text-slate-300">&lt;nazwa&gt;.hdiff.lock.json</span>).
                </>
              )}
            </p>
          ) : (
            <>
              <div className="text-[11px] font-medium text-slate-300">Jak zapisać delty folderów?</div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {(
                  [
                    ["files", "Osobny .hdiff dla każdego pliku", `Folder <nazwa>-hdiff/<ścieżka>.hdiff. Oryginały są dopasowywane po strukturze folderów (jak w .xdp) – folder oryginału może mieć inny poziom zagnieżdżenia.`, Files],
                    ["dir", "Jeden plik .hdiff (natywne foldery)", "Cały folder w jednym pliku <nazwa>.hdiff (HDIFF19). Foldery muszą mieć tę samą strukturę; przy stosowaniu wskazujesz folder oryginału.", FolderTree],
                  ] as const
                ).map(([id, label, hint, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setOptions((o) => ({ ...o, rawLayout: id }))}
                    className={cn(
                      "rounded-md border px-2.5 py-2 text-left transition disabled:opacity-60",
                      layout === id ? "border-emerald-300/60 bg-emerald-500/15" : "border-white/10 bg-white/[0.02] hover:bg-white/5"
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-[11px] font-medium text-slate-100">
                      <Icon className="h-3.5 w-3.5 text-emerald-300" />
                      {label}
                    </span>
                    <span className="mt-0.5 block text-[10.5px] leading-snug text-slate-500">{hint}</span>
                  </button>
                ))}
              </div>
            </>
          )}
          {out === "hdiff" && (
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-amber-200/90">
              <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              {u(kind === 3
                ? "Bez .xdp nie ma manifestu: klucz oryginału (kilka plików, warunek „wszystkie / którykolwiek”) zapisuje się w osobnym pliku .lock.json i sprawdza go ten program (zakładka „Zastosuj”) – sam hpatchz go nie zna. Opcje „struktura folderu”, „folder główny” i samodzielny .exe nie mają zastosowania."
                : "Bez .xdp nie ma opisu patcha: pliki bez zmian są pomijane, a opcje „struktura folderu”, „folder główny” i samodzielny .exe nie mają zastosowania.")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
