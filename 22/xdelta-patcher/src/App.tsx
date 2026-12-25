import { patchExt } from "@/lib/brand";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, Download, Hammer, Loader2, MonitorSmartphone, PackageCheck, ShieldCheck } from "lucide-react";
import { bridge } from "@/lib/bridge";
import type { AppInfo, EngineInfo, Settings } from "@/lib/types";
import { EngineContext, makeEngineCtx } from "@/lib/engine";
import { ApplyTab } from "@/tabs/ApplyTab";
import { BuildTab } from "@/tabs/BuildTab";
import { ChecksumTab } from "@/tabs/ChecksumTab";
import { cn } from "@/utils/cn";

type Tab = "apply" | "build" | "sums";

const TABS: { id: Tab; label: string; sub: string; icon: typeof Hammer }[] = [
  { id: "apply", label: "Zastosuj patch", sub: "patch + folder główny → pliki", icon: PackageCheck },
  { id: "build", label: "Buduj patch", sub: "zmodyfikowane + oryginał → patch", icon: Hammer },
  { id: "sums", label: "Sumy kontrolne", sub: "CRC-32 · MD5 · SHA-1 · SHA-256", icon: ShieldCheck },
];

export default function App() {
  const [tab, setTab] = useState<Tab>("apply");
  const [settings, setSettings] = useState<Settings | null>(null);
  const [engInfo, setEngInfo] = useState<EngineInfo | null>(null);
  const [info, setInfo] = useState<AppInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const settingsRef = useRef<Settings>({});
  // (1.13.0) HDiffPatch jest silnikiem opcjonalnym: gdy go brak, program pobiera go sam (raz) – xdelta3 działa niezależnie
  const [hdInstalling, setHdInstalling] = useState(false);
  const [hdInstallErr, setHdInstallErr] = useState("");
  const autoTried = useRef(false);

  useEffect(() => {
    void (async () => {
      try {
        const [s, x, i] = await Promise.all([bridge.getSettings(), bridge.engineInfo(), bridge.appInfo()]);
        settingsRef.current = s;
        setSettings(s);
        setEngInfo(x);
        setInfo(i);
      } catch {
        setSettings({});
      }
    })();
  }, []);

  const installHdiff = useCallback(async () => {
    setHdInstalling(true);
    setHdInstallErr("");
    try {
      setEngInfo(await bridge.installHdiff());
    } catch (e) {
      setHdInstallErr(e instanceof Error ? e.message : String(e));
    } finally {
      setHdInstalling(false);
    }
  }, []);

  useEffect(() => {
    const h = engInfo?.hdiffpatch;
    if (!bridge.isElectron || !h || h.ok || autoTried.current) return;
    autoTried.current = true;
    void installHdiff();
  }, [engInfo, installHdiff]);

  const eng = useMemo(() => makeEngineCtx(info, engInfo), [info, engInfo]);
  const isH = eng.flavor === "hdiff";
  useEffect(() => {
    document.title = eng.appName;
  }, [eng.appName]);

  /** Podgląd w przeglądarce: przełącznik wydania (XDelta Folder Patcher ↔ HDiff Folder Patcher). */
  const switchFlavor = (f: "full" | "hdiff") => {
    try {
      window.localStorage.setItem("xdp-flavor", f);
      const u = new URL(window.location.href);
      u.searchParams.delete("flavor");
      window.location.href = u.toString();
    } catch {
      window.location.reload();
    }
  };

  const engineStatuses = [
    ...(eng.engines.includes("xdelta3") ? [{ key: "xdelta3", name: "xdelta3", st: engInfo?.xdelta3, ver: engInfo?.xdelta3?.version, path: engInfo?.xdelta3?.path }] : []),
    ...(eng.engines.includes("hdiffpatch")
      ? [{ key: "hdiffpatch", name: "HDiffPatch", st: engInfo?.hdiffpatch, ver: engInfo?.hdiffpatch?.version, path: [engInfo?.hdiffpatch?.diffPath, engInfo?.hdiffpatch?.patchPath].filter(Boolean).join(" + ") }]
      : []),
  ];
  const engineErrors = engineStatuses.filter((e) => e.st && !e.st.ok);
  const hdMissing = engInfo?.hdiffpatch && !engInfo.hdiffpatch.ok;
  const hdEssential = isH; // w wydaniu „hdiff” HDiffPatch jest jedynym silnikiem – brak = poważny błąd; w pełnej wersji to tylko ostrzeżenie

  const saveSettings = useCallback((patch: Settings) => {
    settingsRef.current = { ...settingsRef.current, ...patch };
    void bridge.setSettings(patch).catch(() => undefined);
  }, []);

  // upuszczenie pliku poza polami nie może otwierać go w oknie
  useEffect(() => {
    const prevent = (e: DragEvent) => e.preventDefault();
    window.addEventListener("dragover", prevent);
    window.addEventListener("drop", prevent);
    return () => {
      window.removeEventListener("dragover", prevent);
      window.removeEventListener("drop", prevent);
    };
  }, []);

  return (
    <EngineContext.Provider value={eng}>
    <div className="relative min-h-screen bg-[#070b17] text-slate-200 antialiased">
      <div className="pointer-events-none fixed inset-0 -z-0 overflow-hidden">
        <div className="absolute -left-40 -top-40 h-[480px] w-[480px] rounded-full bg-violet-600/20 blur-[120px]" />
        <div className="absolute -right-32 top-1/3 h-[420px] w-[420px] rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      <div className="relative z-10 mx-auto max-w-[1500px] px-5 pb-10 pt-5 sm:px-8">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className={cn(
                "flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br text-xl font-black text-slate-950 shadow-lg shadow-violet-900/50",
                isH ? "from-emerald-400 to-sky-400" : "from-violet-500 to-cyan-400"
              )}
            >
              {isH ? "H" : "Δ"}
            </div>
            <div>
              <h1 className="text-lg font-semibold leading-tight tracking-tight text-white">{eng.appName}</h1>
              <p className="text-xs text-slate-400">
                {isH ? "Patche HDiffPatch" : "Patche xdelta3 i HDiffPatch"} dla folderów i pojedynczych plików · {patchExt(eng.flavor)} i samodzielne .exe · sumy kontrolne
              </p>
            </div>
          </div>

          <nav className="flex gap-1.5 rounded-2xl border border-white/10 bg-white/[0.04] p-1.5">
            {TABS.map((t) => {
              const Icon = t.icon;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  onClick={() => setTab(t.id)}
                  className={cn(
                    "flex items-center gap-3 rounded-xl px-5 py-2.5 text-left transition",
                    active ? "bg-gradient-to-r from-violet-500 to-cyan-500 text-white shadow-lg shadow-violet-900/40" : "text-slate-300 hover:bg-white/[0.07]"
                  )}
                >
                  <Icon className="h-5 w-5" />
                  <span>
                    <span className="block text-sm font-semibold leading-tight">{t.label}</span>
                    <span className={cn("hidden text-[11px] leading-tight sm:block", active ? "text-white/80" : "text-slate-500")}>{t.sub}</span>
                  </span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 text-xs">
            {busy && (
              <span className="flex items-center gap-1.5 rounded-lg bg-sky-500/15 px-2.5 py-1.5 text-sky-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sky-300" />
                Operacja w toku
              </span>
            )}
            {engineStatuses.map((e) =>
              !e.st ? null : e.st.ok ? (
                <span key={e.key} className="flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-emerald-300" title={e.path}>
                  <CircleCheck className="h-3.5 w-3.5" />
                  {e.name} {e.ver}
                </span>
              ) : e.key === "hdiffpatch" ? (
                <button
                  key={e.key}
                  type="button"
                  disabled={hdInstalling || !bridge.isElectron}
                  onClick={() => void installHdiff()}
                  className={cn(
                    "flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 transition",
                    hdEssential ? "bg-rose-500/15 text-rose-300" : "bg-amber-400/15 text-amber-200 hover:bg-amber-400/25"
                  )}
                  title={e.st.error}
                >
                  {hdInstalling ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
                  {hdInstalling ? "Pobieranie HDiffPatch…" : "HDiffPatch: pobierz"}
                </button>
              ) : (
                <span key={e.key} className="flex items-center gap-1.5 rounded-lg bg-rose-500/15 px-2.5 py-1.5 text-rose-300" title={e.st.error}>
                  <CircleAlert className="h-3.5 w-3.5" />
                  brak {e.name}
                </span>
              )
            )}
            {info && <span className="rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-slate-400">v{info.version}</span>}
          </div>
        </header>

        {!bridge.isElectron && (
          <div className="mt-5 flex items-start gap-3 rounded-xl border border-amber-400/25 bg-amber-400/10 px-4 py-3 text-sm text-amber-100">
            <MonitorSmartphone className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <b>Podgląd w przeglądarce</b> – widoczne są dane demonstracyjne. Prawdziwe patchowanie działa w aplikacji desktopowej: uruchom{" "}
              <code className="rounded bg-black/30 px-1">{isH ? "run-hdiff.bat" : "run.bat"}</code> (Windows) albo{" "}
              <code className="rounded bg-black/30 px-1">{isH ? "./run-hdiff.sh" : "./run.sh"}</code> (Linux / macOS) albo zbuduj program przez{" "}
              <code className="rounded bg-black/30 px-1">{isH ? "build-hdiff.bat" : "build.bat"}</code> /{" "}
              <code className="rounded bg-black/30 px-1">{isH ? "./build-hdiff.sh" : "./build.sh"}</code>. Android: tryb konsolowy w Termux (<code className="rounded bg-black/30 px-1">scripts/termux-setup.sh</code>).
              <span className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-amber-200/80">Wydanie programu:</span>
                {(["full", "hdiff"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => switchFlavor(f)}
                    className={cn(
                      "rounded-lg border px-2.5 py-1 text-xs font-medium transition",
                      eng.flavor === f ? "border-amber-300/60 bg-amber-300/20 text-amber-50" : "border-amber-300/20 text-amber-200/80 hover:border-amber-300/50"
                    )}
                  >
                    {f === "full" ? "XDelta Folder Patcher (xdelta3 + HDiffPatch)" : "HDiff Folder Patcher (tylko HDiffPatch)"}
                  </button>
                ))}
              </span>
            </span>
          </div>
        )}

        {engineErrors
          .filter((e) => e.key !== "hdiffpatch")
          .map((e) => (
            <div key={e.key} className="mt-5 flex items-start gap-3 rounded-xl border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-100">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{e.st?.error}</span>
            </div>
          ))}

        {hdMissing && (
          <div
            className={cn(
              "mt-5 flex flex-wrap items-start gap-3 rounded-xl border px-4 py-3 text-sm",
              hdEssential ? "border-rose-400/25 bg-rose-400/10 text-rose-100" : "border-amber-400/25 bg-amber-400/10 text-amber-100"
            )}
          >
            {hdInstalling ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}
            <span className="min-w-[260px] flex-1">
              {hdInstalling ? (
                <>Pobieranie HDiffPatch (hdiffz + hpatchz) z github.com/sisong/HDiffPatch…</>
              ) : (
                <>
                  <b>HDiffPatch nie jest jeszcze zainstalowany.</b>{" "}
                  {hdEssential ? "To jedyny silnik tego wydania – bez niego nie zbudujesz ani nie zastosujesz patcha." : "Patche xdelta3 działają normalnie; HDiffPatch jest potrzebny tylko do patchy HDiffPatch."}{" "}
                  {bridge.isElectron
                    ? "Kliknij „Pobierz HDiffPatch” (wymaga internetu, ok. 2 MB) albo uruchom node scripts/get-hdiffpatch.cjs."
                    : "W aplikacji desktopowej program pobiera go sam."}
                  {hdInstallErr && <span className="mt-1 block text-xs opacity-80">{hdInstallErr}</span>}
                </>
              )}
            </span>
            {!hdInstalling && bridge.isElectron && (
              <button
                type="button"
                onClick={() => void installHdiff()}
                className="flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                <Download className="h-3.5 w-3.5" />
                Pobierz HDiffPatch
              </button>
            )}
          </div>
        )}

        <main className="mt-6">
          {settings ? (
            <>
              <div className={tab === "apply" ? "" : "hidden"}>
                <ApplyTab settings={settings} saveSettings={saveSettings} globalBusy={busy} setGlobalBusy={setBusy} />
              </div>
              <div className={tab === "build" ? "" : "hidden"}>
                <BuildTab settings={settings} saveSettings={saveSettings} globalBusy={busy} setGlobalBusy={setBusy} />
              </div>
              <div className={tab === "sums" ? "" : "hidden"}>
                <ChecksumTab settings={settings} saveSettings={saveSettings} globalBusy={busy} setGlobalBusy={setBusy} />
              </div>
            </>
          ) : (
            <div className="py-24 text-center text-sm text-slate-500">Ładowanie…</div>
          )}
        </main>
      </div>
    </div>
    </EngineContext.Provider>
  );
}
