import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, FilePlus2, FolderCog, FolderTree, Hammer, Info, RefreshCw, TriangleAlert } from "lucide-react";
import { bridge } from "@/lib/bridge";
import { baseName, dirName, formatBytes, formatDuration, joinPath } from "@/lib/format";
import type { BuildAnalysis, BuildOptions, BuildResult, BuildRow, BuildStatus, Settings } from "@/lib/types";
import { useJob } from "@/lib/useJob";
import { PathPicker } from "@/components/PathPicker";
import { FileTable, type Column } from "@/components/FileTable";
import { LogPanel, ProgressPanel } from "@/components/ProgressPanel";
import { BuildOptionsPanel, DEFAULT_BUILD_OPTIONS } from "@/components/BuildOptionsPanel";
import { Badge, Button, Card, CardHeader, Stat, type Tone } from "@/components/ui";

interface Props {
  settings: Settings;
  saveSettings: (s: Settings) => void;
  globalBusy: boolean;
  setGlobalBusy: (b: boolean) => void;
}

const STATUS: Record<BuildStatus, { label: string; tone: Tone }> = {
  exact: { label: "Ta sama ścieżka", tone: "green" },
  suffix: { label: "Po strukturze", tone: "sky" },
  ambiguous: { label: "Niejednoznaczne", tone: "amber" },
  new: { label: "Nowy plik", tone: "violet" },
};

export function BuildTab({ settings, saveSettings, globalBusy, setGlobalBusy }: Props) {
  const job = useJob(setGlobalBusy);
  const [modDir, setModDir] = useState(settings.modDir ?? "");
  const [origDir, setOrigDir] = useState(settings.origDir ?? "");
  const [options, setOptions] = useState<BuildOptions>({ ...DEFAULT_BUILD_OPTIONS, ...(settings.buildOptions ?? {}) });
  const [patchName, setPatchName] = useState(settings.patchName ?? "");
  const [description, setDescription] = useState("");
  const [analysis, setAnalysis] = useState<BuildAnalysis | null>(null);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [result, setResult] = useState<BuildResult | null>(null);
  const seq = useRef(0);

  const analyze = useCallback(async () => {
    if (!modDir || !origDir) return;
    const my = ++seq.current;
    setResult(null);
    const r = await job.exec(() => bridge.buildAnalyze({ modifiedDir: modDir, originalDir: origDir, options }));
    if (my !== seq.current) return;
    setAnalysis(r);
    setExcluded(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modDir, origDir, options]);

  // automatyczna analiza po wskazaniu obu folderów (lub zmianie dopasowania)
  useEffect(() => {
    if (!modDir || !origDir) {
      setAnalysis(null);
      return;
    }
    void analyze();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modDir, origDir, options.allowSuffix]);

  useEffect(() => {
    saveSettings({ modDir, origDir, buildOptions: options, patchName });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modDir, origDir, options, patchName]);

  const included = useMemo(() => (analysis ? analysis.rows.filter((r) => !excluded.has(r.rel)) : []), [analysis, excluded]);
  const ready = !!analysis && included.length > 0;

  const build = async () => {
    if (!analysis) return;
    const name = patchName.trim() || baseName(modDir);
    const startDir = (settings.patchOut as string | undefined) || dirName(modDir);
    const out = await bridge.pickSavePatch(joinPath(startDir, `${name}.xdp`)).catch(() => null);
    if (!out) return;
    saveSettings({ patchOut: dirName(out) });
    setResult(null);
    const r = await job.exec(() =>
      bridge.buildRun({
        modifiedDir: modDir,
        originalDir: origDir,
        options,
        outFile: out,
        name,
        description,
        excluded: [...excluded],
      })
    );
    if (r) setResult(r);
  };

  const columns: Column<BuildRow>[] = [
    {
      header: "Plik zmodyfikowany",
      cell: (r) => (
        <div className="min-w-0">
          <div className="break-all font-mono text-xs text-slate-200">{r.rel}</div>
          <div className="text-[11px] text-slate-500">{formatBytes(r.size)}</div>
        </div>
      ),
    },
    {
      header: "Oryginał / miejsce w patchu",
      cell: (r) => (
        <div className="flex items-start gap-2">
          <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-600" />
          <div className="min-w-0">
            <div className="break-all font-mono text-xs text-slate-300">{r.status === "new" ? r.storePath : r.origRel}</div>
            <div className="text-[11px] text-slate-500">
              {r.status === "new" ? "brak odpowiednika – zostanie dodany w całości" : formatBytes(r.origSize)}
              {r.candidates.length > 1 && ` · kandydaci: ${r.candidates.length}`}
            </div>
          </div>
        </div>
      ),
    },
    {
      header: "Dopasowanie",
      className: "whitespace-nowrap",
      cell: (r) => (
        <div className="flex flex-col items-start gap-1">
          <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
          {r.weak && <Badge tone="amber">tylko nazwa pliku</Badge>}
        </div>
      ),
    },
  ];

  const counts = analysis?.counts;

  return (
    <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
      {/* LEWA KOLUMNA */}
      <div className="space-y-5">
        <Card>
          <CardHeader step={1} title="Zmodyfikowane pliki" subtitle="Folder zawierający tylko Twoje zmienione pliki – w tej samej strukturze podfolderów co w oryginale." />
          <div className="p-4">
            <PathPicker
              label="Folder ze zmodyfikowanymi plikami"
              hint="Przeciągnij folder tutaj"
              kind="folder"
              dialogTitle="Wybierz folder ze zmodyfikowanymi plikami"
              icon={<FolderCog className="h-5 w-5" />}
              value={modDir}
              onChange={setModDir}
              disabled={job.running}
            />
          </div>
        </Card>

        <Card>
          <CardHeader step={2} title="Oryginał (folder główny)" subtitle="Program sam odnajdzie w nim odpowiedniki plików po nazwach i strukturze folderów." />
          <div className="p-4">
            <PathPicker
              label="Folder główny z oryginalnymi plikami"
              hint="Przeciągnij folder tutaj"
              kind="folder"
              dialogTitle="Wybierz folder główny z oryginalnymi plikami"
              icon={<FolderTree className="h-5 w-5" />}
              value={origDir}
              onChange={setOrigDir}
              disabled={job.running}
            />
          </div>
        </Card>

        <Card>
          <CardHeader step={3} title="Informacje o patchu" subtitle="Opcjonalne – zapisywane w pliku patcha i widoczne przy jego stosowaniu." />
          <div className="space-y-3 p-4">
            <input
              value={patchName}
              onChange={(e) => setPatchName(e.target.value)}
              placeholder={modDir ? baseName(modDir) : "Nazwa patcha"}
              className="h-10 w-full rounded-lg border border-white/10 bg-black/30 px-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-violet-400/60"
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              placeholder="Opis / wersja / uwagi…"
              className="w-full resize-none rounded-lg border border-white/10 bg-black/30 p-3 text-sm text-slate-100 outline-none placeholder:text-slate-600 focus:border-violet-400/60"
            />
          </div>
        </Card>

        <BuildOptionsPanel value={options} onChange={setOptions} disabled={job.running} />

        <div className="flex gap-3">
          <Button variant="secondary" size="lg" onClick={() => void analyze()} disabled={!modDir || !origDir || globalBusy} title="Przeskanuj foldery ponownie">
            <RefreshCw className="h-4 w-4" />
            Odśwież
          </Button>
          <Button variant="primary" size="lg" className="flex-1" onClick={build} disabled={!ready || globalBusy} loading={job.running && job.progress?.stage !== "scan" && !!job.progress}>
            <Hammer className="h-4 w-4" />
            Buduj patch ({included.length})
          </Button>
        </div>
      </div>

      {/* PRAWA KOLUMNA */}
      <div className="min-w-0 space-y-5">
        <ProgressPanel progress={job.progress} running={job.running} onCancel={() => void bridge.cancel()} />

        {result && <BuildResultCard result={result} />}

        {!analysis && !job.running && (
          <Card className="flex flex-col items-center px-8 py-16 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500/25 to-cyan-500/25 text-cyan-200">
              <Hammer className="h-8 w-8" />
            </div>
            <h3 className="text-lg font-semibold text-slate-100">Zbuduj patch z całych folderów</h3>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-400">
              Wskaż folder ze zmodyfikowanymi plikami oraz folder główny oryginału. Program znajdzie odpowiedniki plików po strukturze folderów,
              utworzy delty xdelta i spakuje je do jednego pliku <span className="font-mono text-slate-300">.xdp</span> – bez kopiowania całego oryginału.
            </p>
          </Card>
        )}

        {analysis && (
          <Card>
            <CardHeader
              title="Podgląd dopasowania"
              subtitle={`Pliki zmodyfikowane: ${analysis.modCount} · plików w oryginale: ${analysis.origCount}. Odznacz pozycje, których nie chcesz w patchu.`}
              right={job.running && !job.progress ? <Badge tone="sky">analiza…</Badge> : undefined}
            />
            <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
              <Stat label="Ta sama ścieżka" value={counts?.exact ?? 0} tone="green" />
              <Stat label="Po strukturze" value={counts?.suffix ?? 0} tone="sky" />
              <Stat label="Niejednoznaczne" value={counts?.ambiguous ?? 0} tone="amber" />
              <Stat label="Nowe pliki" value={counts?.new ?? 0} tone="violet" />
            </div>
            {analysis.offset && (
              <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl border border-sky-400/20 bg-sky-400/10 px-3 py-2.5 text-xs leading-relaxed text-sky-200">
                <Info className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Wykryto przesunięcie struktury: <span className="font-mono">{analysis.offset.from || "(korzeń)"}</span> w folderze zmodyfikowanym odpowiada{" "}
                  <span className="font-mono">{analysis.offset.to || "(korzeń)"}</span> w oryginale.
                </span>
              </div>
            )}
            {(counts?.ambiguous ?? 0) > 0 && (
              <div className="mx-4 mb-4 flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-400/10 px-3 py-2.5 text-xs leading-relaxed text-amber-200">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>Dla części plików istnieje kilka pasujących oryginałów o tej samej nazwie. Sprawdź je lub odznacz – lepiej odwzorować pełną ścieżkę folderów.</span>
              </div>
            )}
            <FileTable
              rows={analysis.rows}
              rowKey={(r) => r.rel}
              searchOf={(r) => `${r.rel} ${r.origRel ?? ""}`}
              statusOf={(r) => r.status}
              statusOptions={(Object.keys(STATUS) as BuildStatus[]).map((k) => ({
                value: k,
                label: STATUS[k].label,
                tone: STATUS[k].tone,
                count: counts?.[k] ?? 0,
              }))}
              columns={columns}
              selectable={{
                isChecked: (r) => !excluded.has(r.rel),
                set: (rows, checked) =>
                  setExcluded((prev) => {
                    const n = new Set(prev);
                    rows.forEach((r) => (checked ? n.delete(r.rel) : n.add(r.rel)));
                    return n;
                  }),
              }}
              emptyText="Folder ze zmodyfikowanymi plikami jest pusty."
            />
          </Card>
        )}

        <LogPanel logs={job.logs} />
      </div>
    </div>
  );
}

function BuildResultCard({ result }: { result: BuildResult }) {
  const errors = result.files.filter((f) => f.status === "error");
  return (
    <Card className={result.ok ? "border-emerald-400/25" : "border-amber-400/25"}>
      <div className="flex items-start gap-3 p-5">
        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${result.ok ? "bg-emerald-500/15 text-emerald-300" : "bg-amber-500/15 text-amber-300"}`}>
          {result.ok ? <CheckCircle2 className="h-5 w-5" /> : <TriangleAlert className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-slate-100">{result.ok ? "Patch został zbudowany" : "Patch nie został zapisany"}</h3>
          {result.message && <p className="mt-1 text-sm text-slate-400">{result.message}</p>}
          {result.outFile && <p className="mt-1 break-all font-mono text-xs text-slate-400">{result.outFile}</p>}
        </div>
        {result.outFile && (
          <Button size="sm" variant="secondary" onClick={() => void bridge.showItem(result.outFile!)}>
            Pokaż w folderze
          </Button>
        )}
      </div>
      {result.ok && result.counts && (
        <div className="grid grid-cols-2 gap-3 px-5 pb-5 sm:grid-cols-5">
          <Stat label="Delty" value={result.counts.delta} tone="green" />
          <Stat label="Nowe pliki" value={result.counts.added} tone="violet" />
          <Stat label="Bez zmian" value={result.counts.identical} />
          <Stat label="Rozmiar patcha" value={formatBytes(result.patchSize)} tone="sky" />
          <Stat label="Czas" value={formatDuration(result.durationMs)} />
        </div>
      )}
      {errors.length > 0 && (
        <ul className="space-y-1 border-t border-white/[0.07] px-5 py-3 text-xs text-rose-300">
          {errors.map((e) => (
            <li key={e.rel}>
              <FilePlus2 className="mr-1 inline h-3 w-3" />
              {e.rel}: {e.error}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
