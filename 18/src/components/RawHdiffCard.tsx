import { useEffect, useRef, useState } from "react";
import { CheckCircle2, FileCog, FileDiff, FolderOutput, FolderTree, Info, Play, Save, TriangleAlert } from "lucide-react";
import { bridge } from "@/lib/bridge";
import { baseName, dirName, formatBytes, joinPath } from "@/lib/format";
import type { HdiffInspect, RawApplyResult } from "@/lib/types";
import { useJob } from "@/lib/useJob";
import { Badge, Button, Card, CardHeader } from "@/components/ui";
import { PathPicker } from "@/components/PathPicker";
import { LogPanel, ProgressPanel } from "@/components/ProgressPanel";
import { cn } from "@/utils/cn";

interface Props {
  setGlobalBusy: (b: boolean) => void;
  globalBusy: boolean;
  /** ścieżka .hdiff przekazana z zewnątrz (np. upuszczona w polu patcha) */
  preset?: string;
}

const stripExt = (n: string) => n.replace(/\.(hdiff|hpatch|diff)$/i, "");

/** Propozycja wyniku: obok oryginału, z dopiskiem „_patched”. */
function suggest(oldPath: string, diffPath: string, folder: boolean): string {
  const base = oldPath || diffPath;
  if (!base) return "";
  if (folder) return joinPath(dirName(base), `${stripExt(baseName(oldPath || diffPath))}_patched`);
  const name = baseName(oldPath || stripExt(diffPath));
  const dot = name.lastIndexOf(".");
  const patched = dot > 0 ? `${name.slice(0, dot)}_patched${name.slice(dot)}` : `${name}_patched`;
  return joinPath(dirName(base), patched);
}

/**
 * (1.14.0) Zastosuj SAM plik .hdiff (bez patcha .xdp) – to samo, co robi `hpatchz`, ale z opisem delty, wyborem oryginału i wyniku,
 * paskiem postępu i sumą SHA-256. Obsługuje:
 *   • pojedynczą deltę pary plików (HDIFF13 / SF20 / W26, także VCDIFF i bsdiff4): oryginał (plik) + .hdiff → nowy plik,
 *   • deltę całych folderów (HDIFF19, jeden plik .hdiff): oryginał (folder) + .hdiff → nowy folder,
 *   • FOLDER z wieloma plikami .hdiff (wynik budowy „<nazwa>-hdiff”): oryginał (folder/plik) + folder delt → nowy folder.
 */
export function RawHdiffCard({ globalBusy, setGlobalBusy, preset }: Props) {
  const job = useJob(setGlobalBusy);
  const [diff, setDiff] = useState(preset ?? "");
  const [oldPath, setOldPath] = useState("");
  const [output, setOutput] = useState("");
  const [meta, setMeta] = useState<HdiffInspect | null>(null);
  const [metaErr, setMetaErr] = useState("");
  const [res, setRes] = useState<RawApplyResult | null>(null);
  const [err, setErr] = useState("");
  const touchedOut = useRef(false);

  useEffect(() => {
    if (preset) setDiff(preset);
  }, [preset]);

  // opis delty (hpatchz -info) po wskazaniu pliku / folderu
  useEffect(() => {
    setMeta(null);
    setMetaErr("");
    setRes(null);
    setErr("");
    if (!diff) return;
    let alive = true;
    bridge
      .inspectHdiff(diff)
      .then((m) => alive && setMeta(m))
      .catch((e) => alive && setMetaErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, [diff]);

  const folderOut = !!meta && (meta.kind === "folder" || !!meta.isDir);
  const needsOld = !meta ? true : meta.kind === "folder" ? true : meta.isDir ? true : meta.oldSize !== 0;
  const oldFolderOnly = !!meta?.isDir;

  // podpowiedź miejsca zapisu (dopóki użytkownik nie wpisze własnego)
  useEffect(() => {
    if (!touchedOut.current && diff) setOutput(suggest(oldPath, diff, folderOut));
  }, [diff, oldPath, folderOut]);

  const canRun = !!diff && !!meta && !!output && (!needsOld || !!oldPath) && !globalBusy && !job.running;

  const pickOut = async () => {
    try {
      const p = await bridge.pickSaveAny("Zapisz wynik jako…", output || undefined);
      if (p) {
        touchedOut.current = true;
        setOutput(p);
      }
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  const run = async () => {
    setRes(null);
    setErr("");
    const r = await job.exec(() => (meta?.kind === "folder" ? bridge.applyHdiffFolder(diff, oldPath, output) : bridge.applyRawHdiff(oldPath, diff, output)));
    if (r) setRes(r);
    else setErr("Nie udało się zastosować delty – szczegóły w dzienniku poniżej.");
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[400px_minmax(0,1fr)]">
      <div className="space-y-5">
        <Card>
          <CardHeader
            step={1}
            title="Plik lub folder .hdiff"
            subtitle="Delta HDiffPatch bez patcha .xdp: pojedynczy plik .hdiff (para plików albo cały folder w jednym pliku) lub folder „<nazwa>-hdiff” z wieloma plikami .hdiff."
          />
          <div className="space-y-3 p-4">
            <PathPicker
              label="Delta (.hdiff) lub folder z plikami .hdiff"
              hint="Przeciągnij plik .hdiff albo folder"
              kind="any"
              dialogTitle="Wskaż plik .hdiff albo folder z plikami .hdiff"
              icon={<FileCog className="h-5 w-5" />}
              value={diff}
              onChange={(v) => {
                touchedOut.current = false;
                setDiff(v);
              }}
              disabled={job.running}
            />
            {metaErr && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-400/25 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{metaErr}</span>
              </div>
            )}
            {meta && <MetaBox meta={meta} />}
          </div>
        </Card>

        <Card>
          <CardHeader
            step={2}
            title={needsOld ? (oldFolderOnly ? "Oryginał – folder" : meta?.kind === "folder" ? "Oryginał – folder lub plik" : "Oryginał – plik") : "Oryginał (niepotrzebny)"}
            subtitle={
              !needsOld
                ? "Ta delta zawiera pełną (skompresowaną) kopię nowego pliku – oryginał nie jest potrzebny."
                : oldFolderOnly
                ? "Ta delta dotyczy całych folderów – wskaż FOLDER oryginalny, z którego powstała (dokładnie ta sama struktura)."
                : meta?.kind === "folder"
                ? "Wskaż folder oryginalny (pliki dopasuję po strukturze folderów) albo pojedynczy plik, jeśli w folderze delt jest jedna delta."
                : "Wskaż oryginalny PLIK – ten sam, z którego powstała delta (hpatchz sprawdza zgodność rozmiaru)."
            }
          />
          <div className="p-4">
            <PathPicker
              label={oldFolderOnly ? "Folder oryginalny" : "Oryginał (plik lub folder)"}
              hint="Przeciągnij plik lub folder oryginału"
              kind="any"
              dialogTitle="Wskaż oryginał"
              icon={<FolderTree className="h-5 w-5" />}
              value={oldPath}
              onChange={(v) => {
                setOldPath(v);
              }}
              disabled={job.running}
            />
          </div>
        </Card>

        <Card>
          <CardHeader step={3} title="Gdzie zapisać wynik" subtitle={folderOut ? "Folder wynikowy – oryginał pozostaje nietknięty." : "Nowy plik – oryginał pozostaje nietknięty (program odmówi nadpisania oryginału)."} />
          <div className="space-y-3 p-4">
            {folderOut ? (
              <PathPicker
                label="Folder na wynik"
                hint="Wybierz lub utwórz folder"
                kind="folder"
                createOk
                dialogTitle="Wybierz (lub utwórz) folder wynikowy"
                icon={<FolderOutput className="h-5 w-5" />}
                value={output}
                onChange={(v) => {
                  touchedOut.current = true;
                  setOutput(v);
                }}
                disabled={job.running}
              />
            ) : (
              <div className="flex items-center gap-2">
                <input
                  value={output}
                  onChange={(e) => {
                    touchedOut.current = true;
                    setOutput(e.target.value);
                  }}
                  placeholder="Wynik zapisz jako…"
                  disabled={job.running}
                  className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-200 outline-none focus:border-violet-400/50"
                />
                <Button variant="secondary" size="sm" onClick={() => void pickOut()} disabled={job.running}>
                  <Save className="h-3.5 w-3.5" />
                  Zapisz jako…
                </Button>
              </div>
            )}
          </div>
        </Card>

        <Button variant="primary" size="lg" className="w-full" onClick={() => void run()} disabled={!canRun}>
          <Play className="h-4 w-4 fill-current" />
          Zastosuj deltę .hdiff
        </Button>
      </div>

      <div className="min-w-0 space-y-5">
        <ProgressPanel progress={job.progress} running={job.running} onCancel={() => void bridge.cancel()} />
        {res && <ResultBox res={res} />}
        {err && !res && (
          <div className="flex items-start gap-2 rounded-xl border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{err}</span>
          </div>
        )}
        {!res && !job.running && job.logs.length === 0 && (
          <Card className="flex flex-col items-center px-8 py-14 text-center">
            <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500/25 to-cyan-500/25 text-emerald-200">
              <FileDiff className="h-8 w-8" />
            </div>
            <h3 className="text-lg font-semibold text-slate-100">Delta HDiffPatch bez patcha .xdp</h3>
            <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate-400">
              Wskaż plik <span className="font-mono text-slate-300">.hdiff</span> (albo folder z takimi plikami), oryginał i miejsce zapisu. Program użyje <span className="font-mono text-slate-300">hpatchz</span> –
              dokładnie tak, jak w wierszu poleceń – a po zakończeniu poda sumę SHA-256 wyniku. Działają też delty zrobione poza tym programem (HDIFF13, -SD, -WD, VCDIFF, bsdiff4, różnica folderów).
            </p>
          </Card>
        )}
        <LogPanel logs={job.logs} />
      </div>
    </div>
  );
}

function MetaBox({ meta }: { meta: HdiffInspect }) {
  return (
    <div className="rounded-lg border border-emerald-400/20 bg-emerald-500/5 px-3 py-2.5 text-xs text-slate-300">
      <div className="mb-1 flex items-center gap-2 font-medium text-emerald-100">
        <Info className="h-3.5 w-3.5" />
        {meta.kind === "folder" ? "Folder z plikami .hdiff" : meta.kindLabel}
        <Badge tone="green">{formatBytes(meta.size)}</Badge>
      </div>
      {meta.kind === "folder" ? (
        <ul className="space-y-0.5 text-[11px] text-slate-400">
          <li>Plików .hdiff: {meta.count}</li>
          {meta.files?.slice(0, 5).map((f) => (
            <li key={f.rel} className="break-all font-mono">
              {f.rel} <span className="text-slate-500">({formatBytes(f.size)})</span>
            </li>
          ))}
          {(meta.count ?? 0) > 5 && <li>… i {(meta.count ?? 0) - 5} kolejnych</li>}
        </ul>
      ) : (
        <ul className="space-y-0.5 text-[11px] text-slate-400">
          {meta.isDir && <li>Delta całych folderów{meta.fileCount ? ` (${meta.fileCount} pozycji w nowym folderze)` : ""}</li>}
          {meta.oldSize !== undefined && <li>Oczekiwany rozmiar oryginału: {formatBytes(meta.oldSize)}</li>}
          {meta.newSize !== undefined && <li>Rozmiar wyniku: {formatBytes(meta.newSize)}</li>}
          {meta.compress && <li>Kompresja delty: {meta.compress}</li>}
          {meta.checksum && <li>Suma kontrolna w delcie: {meta.checksum}</li>}
        </ul>
      )}
    </div>
  );
}

function ResultBox({ res }: { res: RawApplyResult }) {
  const bad = res.items?.filter((i) => i.status === "error" || i.status === "missing" || i.status === "wrong-version") ?? [];
  return (
    <Card className={cn(res.failed ? "border-amber-400/25" : "border-emerald-400/25")}>
      <div className="flex items-start gap-3 p-5">
        <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", res.failed ? "bg-amber-500/15 text-amber-300" : "bg-emerald-500/15 text-emerald-300")}>
          {res.failed ? <TriangleAlert className="h-5 w-5" /> : <CheckCircle2 className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-slate-100">{res.isDir ? "Folder został odtworzony" : "Plik został odtworzony"}</h3>
          <p className="mt-1 break-all font-mono text-xs text-slate-400">{res.output}</p>
          {res.kind && <p className="mt-1 text-xs text-slate-500">Delta: {res.kind}</p>}
          {res.sha256 && (
            <p className="mt-2 break-all text-xs text-slate-400">
              SHA-256: <span className="font-mono text-slate-300">{res.sha256}</span>
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500">
            {res.isDir ? `${res.files ?? 0} plik(ów) · ` : ""}
            {formatBytes(res.bytes)}
            {res.applied !== undefined ? ` · zastosowano ${res.applied}, nowych ${res.added ?? 0}, pominięto ${res.skipped ?? 0}, błędów ${res.failed ?? 0}` : ""}
          </p>
          {bad.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-[11px] text-amber-200/90">
              {bad.slice(0, 12).map((b) => (
                <li key={b.rel} className="break-all">
                  • <span className="font-mono">{b.rel}</span> – {b.error ?? b.status}
                </li>
              ))}
              {bad.length > 12 && <li>… i {bad.length - 12} kolejnych (szczegóły w dzienniku).</li>}
            </ul>
          )}
        </div>
        <Button size="sm" variant="secondary" onClick={() => void bridge.showItem(res.output)}>
          Pokaż w folderze
        </Button>
      </div>
    </Card>
  );
}
