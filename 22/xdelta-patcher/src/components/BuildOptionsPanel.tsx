import { useState } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { CHECKSUM_LABEL, ENGINE_LABEL, type BuildOptions, type ChecksumAlgo, type Engine, type HdiffChecksum, type HdiffCompress, type HdiffFormat, type HdiffMode, type HdiffOptions, type Secondary } from "@/lib/types";
import { useEngine } from "@/lib/engine";
import { cn } from "@/utils/cn";
import { Card, Select, Switch } from "./ui";

export const DEFAULT_IGNORE = ["Thumbs.db", "desktop.ini", ".DS_Store", ".xdp-work-*/", ".xdp-ascii/", "_xdp_backup/"].join("\n");

export const DEFAULT_HDIFF_OPTIONS: HdiffOptions = {
  mode: "auto",
  matchScore: 6,
  matchBlock: 64,
  format: "sd",
  compress: "zstd",
  level: 21,
  threads: 4,
  verify: true,
  checksum: "default",
};

/** Zakres i poziom domyślny każdej kompresji hdiffz (-c-…) – jak w electron/core/hdiffpatch.cjs. */
export const HDIFF_COMPRESSORS: Record<HdiffCompress, { label: string; min: number; max: number; def: number }> = {
  zstd: { label: "zstd – szybko, dobry stopień (zalecane)", min: 0, max: 22, def: 21 },
  lzma2: { label: "lzma2 – najmniejszy patch", min: 0, max: 9, def: 9 },
  lzma: { label: "lzma", min: 0, max: 9, def: 9 },
  zlib: { label: "zlib (deflate)", min: 1, max: 9, def: 9 },
  ldef: { label: "ldef (libdeflate – szybszy zlib)", min: 1, max: 12, def: 12 },
  bzip2: { label: "bzip2", min: 1, max: 9, def: 9 },
  no: { label: "bez kompresji", min: 0, max: 0, def: 0 },
};

export const DEFAULT_BUILD_OPTIONS: BuildOptions = {
  engine: "xdelta3",
  hdiff: DEFAULT_HDIFF_OPTIONS,
  output: "xdp",
  rawLayout: "files",
  level: 6,
  secondary: "default",
  checksum: true,
  srcWindowMB: 64,
  allowSuffix: true,
  includeIdentical: false,
  includeRootFolder: false,
  keepLayout: true,
  makeExe: false,
  makeLocked: false,
  lockMethod: "sha256",
  checksums: ["crc32", "md5", "sha1"],
  writeChecksumFile: true,
  ignore: DEFAULT_IGNORE,
};

export function BuildOptionsPanel({
  value,
  onChange,
  disabled,
}: {
  value: BuildOptions;
  onChange: (v: BuildOptions) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const set = <K extends keyof BuildOptions>(k: K, v: BuildOptions[K]) => onChange({ ...value, [k]: v });
  const eng = useEngine();
  const engine: Engine = eng.engines.includes(value.engine) ? value.engine : eng.defaultEngine;
  const isH = engine === "hdiffpatch";
  const h = { ...DEFAULT_HDIFF_OPTIONS, ...(value.hdiff ?? {}) };
  const patchH = (p: Partial<HdiffOptions>) => onChange({ ...value, hdiff: { ...h, ...p } });
  const setH = <K extends keyof HdiffOptions>(k: K, v: HdiffOptions[K]) => patchH({ [k]: v } as Partial<HdiffOptions>);
  const comp = HDIFF_COMPRESSORS[h.compress] ?? HDIFF_COMPRESSORS.zstd;
  return (
    <Card>
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-5 py-3.5">
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-100">
          <SlidersHorizontal className="h-4 w-4 text-slate-400" />
          Opcje zaawansowane ({ENGINE_LABEL[engine]})
        </span>
        <ChevronDown className={cn("h-4 w-4 text-slate-400 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className={cn("space-y-4 border-t border-white/[0.07] px-5 py-4", disabled && "pointer-events-none opacity-60")}>
          {eng.engines.length > 1 && (
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-slate-300">Silnik delt</div>
              <div className="grid grid-cols-2 gap-2">
                {eng.engines.map((e) => (
                  <button
                    key={e}
                    type="button"
                    onClick={() => onChange({ ...value, engine: e })}
                    className={cn(
                      "rounded-xl border px-3 py-2 text-left transition",
                      engine === e ? "border-violet-400/60 bg-violet-500/15 text-white" : "border-white/10 text-slate-400 hover:border-white/25"
                    )}
                  >
                    <span className="block text-sm font-semibold">{ENGINE_LABEL[e]}</span>
                    <span className="block text-[11px] leading-snug text-slate-400">
                      {e === "xdelta3" ? "VCDIFF (RFC 3284) – sprawdzony standard, delty strumieniowe" : "hdiffz / hpatchz – zwykle mniejsze patche dla dużych plików, szybkie stosowanie"}
                    </span>
                  </button>
                ))}
              </div>
              <p className="text-[11px] leading-relaxed text-slate-500">
                Silnik jest zapisany w patchu – przy stosowaniu program rozpoznaje go sam (patche xdelta3 z wcześniejszych wersji działają bez zmian).
              </p>
            </div>
          )}
          {isH ? (
            <HdiffFields h={h} setH={setH} patchH={patchH} comp={comp} deflate={value.level} setDeflate={(v) => set("level", v)} />
          ) : (
          <>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="block text-xs text-slate-400">Poziom kompresji</span>
              <Select
                className="w-full"
                value={value.level}
                onChange={(v) => set("level", v)}
                options={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({
                  value: n,
                  label: n === 0 ? "0 – bez kompresji" : n === 6 ? "6 – domyślny" : n === 9 ? "9 – maksymalny" : String(n),
                }))}
              />
            </label>
            <label className="space-y-1">
              <span className="block text-xs text-slate-400">Kompresja wtórna</span>
              <Select<Secondary>
                className="w-full"
                value={value.secondary}
                onChange={(v) => set("secondary", v)}
                options={[
                  { value: "default", label: "Domyślna" },
                  { value: "none", label: "Wyłączona" },
                  { value: "lzma", label: "LZMA" },
                  { value: "djw", label: "DJW" },
                  { value: "fgk", label: "FGK" },
                ]}
              />
            </label>
            <label className="col-span-2 space-y-1">
              <span className="block text-xs text-slate-400">Okno źródła (pamięć na duże pliki)</span>
              <Select
                className="w-full"
                value={value.srcWindowMB}
                onChange={(v) => set("srcWindowMB", v)}
                options={[64, 128, 256, 512, 1024, 2048].map((n) => ({
                  value: n,
                  label: n === 64 ? "64 MB – domyślne" : n >= 1024 ? `${n / 1024} GB` : `${n} MB`,
                }))}
              />
              <span className="block text-[11px] leading-relaxed text-slate-500">
                Większe okno daje lepsze delty dla ogromnych plików (kosztem RAM). Wartość jest zapisywana w patchu.
              </span>
            </label>
          </div>
          <Switch
            checked={value.checksum}
            onChange={(v) => set("checksum", v)}
            label="Suma kontrolna Adler32 w patchu"
            hint="Dodatkowa weryfikacja xdelta (oprócz SHA-256, które program zawsze sprawdza)."
          />
          </>
          )}
          <Switch
            checked={value.allowSuffix}
            onChange={(v) => set("allowSuffix", v)}
            label="Inteligentne dopasowanie po strukturze"
            hint="Gdy plik nie leży w identycznej ścieżce, szuka oryginału po wspólnym końcu ścieżki (np. Mod/Gra/data/a.bin ↔ data/a.bin)."
          />
          <div className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
            <div className="text-xs font-medium text-slate-300">Sumy kontrolne zapisywane w patchu</div>
            <div className="flex flex-wrap gap-2">
              <span className="rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-200" title="Zawsze włączone – to ona decyduje o poprawności plików">
                SHA-256 (zawsze)
              </span>
              {(["crc32", "md5", "sha1", "sha512"] as ChecksumAlgo[]).map((a) => {
                const on = value.checksums.includes(a);
                return (
                  <label
                    key={a}
                    className={cn(
                      "flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition",
                      on ? "border-violet-400/50 bg-violet-500/15 text-violet-100" : "border-white/10 text-slate-400 hover:border-white/25"
                    )}
                  >
                    <input
                      type="checkbox"
                      className="h-3.5 w-3.5 accent-violet-500"
                      checked={on}
                      onChange={(e) => set("checksums", e.target.checked ? [...value.checksums, a] : value.checksums.filter((x) => x !== a))}
                    />
                    {CHECKSUM_LABEL[a]}
                  </label>
                );
              })}
            </div>
            <p className="text-[11px] leading-relaxed text-slate-500">
              Każdy plik źródłowy i wynikowy dostaje wszystkie wybrane sumy. Przy stosowaniu patcha program sprawdza je przed i po zapisie. CRC-32 / MD5 / SHA-1 ułatwiają porównanie
              z sumami publikowanymi przez autorów gier i modów.
            </p>
            <Switch
              checked={value.writeChecksumFile}
              onChange={(v) => set("writeChecksumFile", v)}
              label="Zapisz plik z sumami obok patcha (.sha256)"
              hint="Odbiorca może zweryfikować pobrany plik .xdp / .exe w zakładce „Sumy kontrolne”."
            />
          </div>
          <label className="block space-y-1">
            <span className="block text-xs text-slate-400">Ignorowane pliki i foldery (po jednym wzorcu w linii)</span>
            <textarea
              value={value.ignore}
              onChange={(e) => set("ignore", e.target.value)}
              rows={4}
              spellCheck={false}
              className="w-full resize-y rounded-lg border border-white/10 bg-black/30 p-2.5 font-mono text-xs text-slate-200 outline-none focus:border-violet-400/60"
            />
            <span className="block text-[11px] text-slate-500">Wzorce: * ? **, końcowy „/” oznacza folder, np. *.tmp, .git/, saves/**</span>
          </label>
        </div>
      )}
    </Card>
  );
}

function HdiffFields({
  h,
  setH,
  patchH,
  comp,
  deflate,
  setDeflate,
}: {
  h: HdiffOptions;
  setH: <K extends keyof HdiffOptions>(k: K, v: HdiffOptions[K]) => void;
  patchH: (p: Partial<HdiffOptions>) => void;
  comp: { min: number; max: number; def: number };
  deflate: number;
  setDeflate: (v: number) => void;
}) {
  const levels = Array.from({ length: comp.max - comp.min + 1 }, (_, i) => comp.min + i);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1">
          <span className="block text-xs text-slate-400">Kompresja delty (-c)</span>
          <Select<HdiffCompress>
            className="w-full"
            value={h.compress}
            onChange={(v) => {
              patchH({ compress: v, level: HDIFF_COMPRESSORS[v].def });
            }}
            options={(Object.keys(HDIFF_COMPRESSORS) as HdiffCompress[]).map((k) => ({ value: k, label: HDIFF_COMPRESSORS[k].label }))}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-slate-400">Poziom kompresji</span>
          <Select
            className="w-full"
            value={h.level}
            onChange={(v) => setH("level", v)}
            options={levels.map((n) => ({ value: n, label: n === comp.def ? `${n} – domyślny` : String(n) }))}
          />
        </label>
        <label className="col-span-2 space-y-1">
          <span className="block text-xs text-slate-400">Format delty</span>
          <Select<HdiffFormat>
            className="w-full"
            value={h.format}
            onChange={(v) => setH("format", v)}
            options={[
              { value: "sd", label: "HDIFFSF20 (-SD) – pojedyncza skompresowana delta (zalecane)" },
              { value: "wd", label: "HDIFFW26 (-WD) – delta okienkowa, mało RAM przy stosowaniu" },
              { value: "std", label: "HDIFF13 – klasyczna (zgodna ze starszymi hpatchz)" },
              { value: "vcd", label: "VCDIFF (-VCD) – zgodny z xdelta3 / open-vcdiff (tylko pary plików)" },
              { value: "bsd", label: "bsdiff4 (-BSD) – zgodny z bsdiff (tylko pary plików)" },
            ]}
          />
          <span className="block text-[11px] leading-relaxed text-slate-500">
            Format wpływa na pliki .hdiff w patchu i w wyniku „.hdiff”. VCDIFF i bsdiff4 działają tylko dla pojedynczych plików – przy różnicy całych folderów program użyje formatu -SD.
          </span>
        </label>
        <label className="col-span-2 space-y-1">
          <span className="block text-xs text-slate-400">Suma kontrolna w delcie (-C) – różnica folderów i format -WD</span>
          <Select<HdiffChecksum>
            className="w-full"
            value={h.checksum ?? "default"}
            onChange={(v) => setH("checksum", v)}
            options={[
              { value: "default", label: "Domyślna (fadler64 dla folderów, xxh128 dla -WD) – zalecane" },
              { value: "xxh128", label: "XXH128 – szybka i dokładna" },
              { value: "xxh3", label: "XXH3" },
              { value: "md5", label: "MD5" },
              { value: "crc32", label: "CRC-32" },
              { value: "no", label: "Bez sum (najszybciej, bez kontroli wyniku przez hpatchz)" },
            ]}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-slate-400">Tryb dopasowania</span>
          <Select<HdiffMode>
            className="w-full"
            value={h.mode}
            onChange={(v) => setH("mode", v)}
            options={[
              { value: "auto", label: "Auto (-m do 1 GB, dalej -s)" },
              { value: "m", label: "-m – w pamięci, najmniejszy patch" },
              { value: "s", label: "-s – strumień, szybko, mało RAM" },
            ]}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-slate-400">Wątki (-p)</span>
          <Select
            className="w-full"
            value={h.threads}
            onChange={(v) => setH("threads", v)}
            options={[1, 2, 4, 8, 16].map((n) => ({ value: n, label: n === 4 ? "4 – domyślnie" : String(n) }))}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-slate-400">Dokładność dopasowania -m (matchScore)</span>
          <Select
            className="w-full"
            value={h.matchScore}
            onChange={(v) => setH("matchScore", v)}
            options={[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => ({ value: n, label: n === 6 ? "6 – domyślnie" : n <= 4 ? `${n} – pliki binarne` : `${n} – tekst` }))}
          />
        </label>
        <label className="space-y-1">
          <span className="block text-xs text-slate-400">Blok dopasowania -s (bajty)</span>
          <Select
            className="w-full"
            value={h.matchBlock}
            onChange={(v) => setH("matchBlock", v)}
            options={[16, 32, 64, 256, 1024, 65536].map((n) => ({ value: n, label: n === 64 ? "64 – domyślnie" : n >= 1024 ? `${n / 1024} KB` : String(n) }))}
          />
        </label>
        <label className="col-span-2 space-y-1">
          <span className="block text-xs text-slate-400">Kompresja pełnych kopii plików (deflate – nowe pliki)</span>
          <Select
            className="w-full"
            value={deflate}
            onChange={(v) => setDeflate(v)}
            options={[
              { value: 0, label: "0 – bez kompresji" },
              { value: 6, label: "6 – domyślna" },
              { value: 9, label: "9 – maksymalna" },
            ]}
          />
        </label>
      </div>
      <Switch
        checked={h.verify}
        onChange={(v) => setH("verify", v)}
        label="hdiffz sprawdza deltę po utworzeniu"
        hint="Bez opcji -d: hdiffz zastosuje deltę na starym pliku i porówna z nowym (wolniej, ale bezpieczniej). SHA-256 wyniku i tak jest weryfikowane przy stosowaniu."
      />
    </div>
  );
}
