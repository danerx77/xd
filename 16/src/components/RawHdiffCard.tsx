import { useState } from "react";
import { ChevronDown, FileCog, FileDiff, FileOutput, Play } from "lucide-react";
import { bridge } from "@/lib/bridge";
import { baseName, formatBytes } from "@/lib/format";
import { Button, Card } from "@/components/ui";
import { PathPicker } from "@/components/PathPicker";
import { cn } from "@/utils/cn";

interface Props {
  globalBusy: boolean;
  setGlobalBusy: (b: boolean) => void;
}

/**
 * (1.13.0) Surowa delta HDiffPatch: oryginał + plik .hdiff → wynik (hpatchz), bez patcha .xdp.
 * HDiffPatch tworzy własne pliki .hdiff dla PARY plików; ta karta stosuje je bezpośrednio (np. delty z zaznaczonej przy budowie opcji
 * „Zapisz też surowe delty .hdiff” albo wyprodukowane ręcznie przez hdiffz).
 */
export function RawHdiffCard({ globalBusy, setGlobalBusy }: Props) {
  const [open, setOpen] = useState(false);
  const [oldFile, setOldFile] = useState("");
  const [diffFile, setDiffFile] = useState("");
  const [output, setOutput] = useState("");
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const canRun = !!oldFile && !!diffFile && !!output && !globalBusy && !running;

  const pickOut = async () => {
    try {
      const p = await bridge.pickSaveAny("Zapisz wynik jako…", output || (oldFile ? `${oldFile}.new` : undefined));
      if (p) setOutput(p);
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const run = async () => {
    setRunning(true);
    setGlobalBusy(true);
    setMsg(null);
    try {
      const r = await bridge.applyRawHdiff(oldFile, diffFile, output);
      setMsg({ ok: true, text: `Gotowe: ${baseName(r.output)} (${formatBytes(r.bytes)}) · SHA-256 ${r.sha256}` });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setRunning(false);
      setGlobalBusy(false);
    }
  };

  return (
    <Card>
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-5 py-3.5 text-left">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <FileCog className="h-4 w-4 text-emerald-300" />
          Surowa delta HDiffPatch (.hdiff) – bez patcha .xdp
        </span>
        <ChevronDown className={cn("h-4 w-4 text-slate-400 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-3 border-t border-white/[0.07] px-5 py-4">
          <p className="text-xs leading-relaxed text-slate-400">
            HDiffPatch zapisuje delty we własnych plikach <b>.hdiff</b> (jedna para plików: oryginał + delta → nowy plik), a nie w .xdp. Tu zastosujesz taki plik
            bezpośrednio (hpatchz) – także delty zrobione poza tym programem.
          </p>
          <PathPicker label="Oryginał (plik)" hint="Przeciągnij oryginalny plik" kind="file" value={oldFile} onChange={setOldFile} dialogTitle="Wskaż oryginalny plik" icon={<FileDiff className="h-5 w-5" />} disabled={running} />
          <PathPicker label="Delta (.hdiff)" hint="Przeciągnij plik .hdiff" kind="file" value={diffFile} onChange={setDiffFile} dialogTitle="Wskaż plik .hdiff" icon={<FileCog className="h-5 w-5" />} disabled={running} />
          <div className="flex items-center gap-2">
            <input
              value={output}
              onChange={(e) => setOutput(e.target.value)}
              placeholder="Wynik zapisz jako…"
              disabled={running}
              className="min-w-0 flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-sm text-slate-200 outline-none focus:border-violet-400/50"
            />
            <Button variant="secondary" size="sm" onClick={() => void pickOut()} disabled={running}>
              <FileOutput className="h-3.5 w-3.5" />
              Zapisz jako…
            </Button>
          </div>
          <div className="flex items-center gap-3">
            <Button onClick={() => void run()} disabled={!canRun}>
              <Play className="h-4 w-4" />
              Zastosuj deltę .hdiff
            </Button>
            {msg && <span className={cn("break-all text-xs", msg.ok ? "text-emerald-300" : "text-rose-300")}>{msg.text}</span>}
          </div>
        </div>
      )}
    </Card>
  );
}
