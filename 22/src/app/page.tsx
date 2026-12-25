import { formatSize, listProjectFiles, projectVersion } from "@/lib/project";

export const dynamic = "force-dynamic";

type Platform = {
  name: string;
  badge: string;
  tone: string;
  status: string;
  outputs: string[];
  commands: string[];
  note: string;
};

const PLATFORMS: Platform[] = [
  {
    name: "Windows 10/11 x64",
    badge: "EXE",
    tone: "border-sky-400/40 bg-sky-400/10 text-sky-200",
    status: "Bez zmian – wszystkie .bat zachowane",
    outputs: [
      "XDelta-Folder-Patcher-<wersja>-portable.exe (pełna, Electron)",
      "XDelta-Patcher-Lite / -Mini-<wersja>.exe (C#, bez Node.js)",
      "HDiff-Folder-Patcher / HDiff-Patcher-Lite / -Mini",
    ],
    commands: ["build.bat", "build-lite.bat", "build-hdiff.bat", "run.bat"],
    note: "Samodzielne patchery .exe (patch wbudowany w plik) powstają tylko dla Windows.",
  },
  {
    name: "Linux x64 / arm64",
    badge: "NOWE",
    tone: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
    status: "Natywna budowa – pełna wersja z oknem",
    outputs: ["…-linux-<arch>.AppImage", "…-linux-<arch>.tar.gz", "…-linux-<arch>.deb (opcjonalnie)"],
    commands: ["bash build.sh", "bash build.sh hfull", "bash run.sh", "./xdp --help"],
    note: "xdelta3, hdiffz i hpatchz są pobierane automatycznie i pakowane do programu. Zweryfikowano: AppImage i tar.gz zbudowane na Linuksie.",
  },
  {
    name: "macOS Intel / Apple Silicon",
    badge: "NOWE",
    tone: "border-violet-400/40 bg-violet-400/10 text-violet-200",
    status: "Natywna budowa – tylko na komputerze z macOS",
    outputs: ["…-mac-arm64.dmg / .zip", "…-mac-x64.dmg / .zip"],
    commands: ["bash build.sh", "XDP_ARCH=x64 bash build.sh", "XDP_MAC_ADHOC=1 bash build.sh", "bash run.sh"],
    note: "Pakiet .dmg buduje się wyłącznie na macOS (ograniczenie Apple). Program jest niepodpisany – pierwsze uruchomienie: prawy przycisk → Otwórz.",
  },
  {
    name: "Android",
    badge: "CLI",
    tone: "border-amber-400/40 bg-amber-400/10 text-amber-200",
    status: "Okno nie jest możliwe – działa tryb konsolowy w Termux",
    outputs: ["Brak APK: Electron i WinForms nie istnieją na Androidzie", "Ten sam rdzeń: budowa i stosowanie .xdp / .hdiff, sumy"],
    commands: ["bash scripts/termux-setup.sh", "xdp apply patch.xdp /sdcard/Gra -o /sdcard/Gra2", "xdp build mod orig -o patch.xdp"],
    note: "Patche są w obie strony zgodne z Windows / Linux / macOS. Natywne APK wymagałoby przepisania rdzenia (Kotlin / WASM) – opisane w AGENTS.md §20.",
  },
];

const NEWS = [
  "Linux i macOS: build.sh / build-hdiff.sh / run.sh / run-hdiff.sh + electron-builder-unix*.yml (AppImage, tar.gz, deb, dmg, zip).",
  "get-xdelta.cjs pobiera oficjalne binarki xdelta3 3.3.0 dla Windows, Linux i macOS (x86_64 i arm64) lub używa pakietu systemowego (--system).",
  "get-hdiffpatch.cjs sam wybiera platformę; macOS dostaje binarki uniwersalne.",
  "Tryb konsolowy xdp (scripts/xdp-cli.cjs): doctor, info, build, apply, check, hash, raw – ten sam rdzeń co okno, działa w Termux.",
  "main.cjs: Linux AppImage / root / AppArmor – automatyczne wyłączenie piaskownicy systemowej (XDP_NO_SANDBOX).",
  "selftest.cjs: +80 kontroli (skrypty .sh, pliki yml, czytnik tar.gz, CLI end-to-end dla obu silników).",
  "Format .xdp v1–v6, stopki .exe, wszystkie .bat, .ps1, lite/XdpLite.cs i ikony – bez zmian.",
];

function groupFiles(files: { path: string; size: number }[]) {
  const groups = new Map<string, { path: string; size: number }[]>();
  for (const f of files) {
    const top = f.path.includes("/") ? f.path.split("/")[0] + "/" : "(korzeń)";
    if (!groups.has(top)) groups.set(top, []);
    groups.get(top)!.push(f);
  }
  return [...groups.entries()].sort((a, b) => (a[0] === "(korzeń)" ? -1 : b[0] === "(korzeń)" ? 1 : a[0].localeCompare(b[0])));
}

export default async function HomePage() {
  const [files, version] = await Promise.all([listProjectFiles(), projectVersion()]);
  const total = files.reduce((s, f) => s + f.size, 0);
  const groups = groupFiles(files);

  return (
    <main className="mx-auto max-w-6xl px-5 py-10 text-slate-200">
      <header className="rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900 to-slate-950 p-8 shadow-2xl">
        <p className="text-xs uppercase tracking-[0.18em] text-sky-300">Windows · Linux · macOS · Android (Termux)</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white">XDelta Folder Patcher <span className="text-sky-300">{version}</span></h1>
        <p className="mt-3 max-w-3xl text-slate-300">
          Masowe tworzenie i stosowanie patchy <b>xdelta3</b> i <b>HDiffPatch</b> dla całych folderów (gry, tłumaczenia, mody) ze zachowaniem struktury. Projekt z folderu <code className="rounded bg-white/10 px-1">21/</code>{" "}
          repozytorium <code className="rounded bg-white/10 px-1">danerx77/xd</code> został rozwinięty, nie zbudowany od nowa – wszystkie pliki, <code className="rounded bg-white/10 px-1">.bat</code>, <code className="rounded bg-white/10 px-1">.exe</code>-owe
          wersje Lite i skrypty zostały zachowane, a dodano Linux, macOS i tryb konsolowy dla Androida.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a href="/api/download" className="rounded-xl bg-sky-500 px-5 py-2.5 font-medium text-slate-950 transition hover:bg-sky-400">Pobierz ZIP programu ({files.length} plików, {formatSize(total)})</a>
          <a href="/api/docs" className="rounded-xl border border-white/20 px-5 py-2.5 font-medium text-white transition hover:bg-white/10">AGENTS.md – dokumentacja</a>
          <a href="/preview/index.html" target="_blank" rel="noreferrer" className="rounded-xl border border-white/20 px-5 py-2.5 font-medium text-white transition hover:bg-white/10">Podgląd UI w nowej karcie</a>
        </div>
        <p className="mt-3 text-sm text-slate-400">Archiwum ma układ repozytorium: <code>build.bat</code>, <code>build.sh</code>, <code>package.json</code>, <code>electron/</code>, <code>lite/</code> leżą w korzeniu ZIP-a.</p>
      </header>

      <section className="mt-10">
        <h2 className="text-2xl font-semibold text-white">Budowanie na każdej platformie</h2>
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {PLATFORMS.map((p) => (
            <article key={p.name} className="rounded-2xl border border-white/10 bg-slate-900/70 p-6">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-semibold text-white">{p.name}</h3>
                <span className={`rounded-full border px-3 py-0.5 text-xs font-semibold ${p.tone}`}>{p.badge}</span>
              </div>
              <p className="mt-1 text-sm text-slate-400">{p.status}</p>
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-300">
                {p.outputs.map((o) => (
                  <li key={o}>{o}</li>
                ))}
              </ul>
              <div className="mt-4 flex flex-wrap gap-2">
                {p.commands.map((c) => (
                  <code key={c} className="rounded-lg bg-black/50 px-2.5 py-1 text-xs text-emerald-300">{c}</code>
                ))}
              </div>
              <p className="mt-4 text-sm text-slate-400">{p.note}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-10 grid gap-5 md:grid-cols-2">
        <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-6">
          <h2 className="text-xl font-semibold text-white">Nowości w {version}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-slate-300">
            {NEWS.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        </article>
        <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-6">
          <h2 className="text-xl font-semibold text-white">Czy da się na Androida?</h2>
          <div className="mt-3 space-y-3 text-sm text-slate-300">
            <p><b className="text-white">Okno / APK – nie z tego kodu.</b> Pełna wersja to Electron (Chromium + Node.js), którego nie ma na Androidzie; wersje Lite to WinForms (.NET Framework) – tylko Windows.</p>
            <p><b className="text-white">Tryb konsolowy – tak.</b> Rdzeń to czysty Node.js, więc w Termux (F-Droid) działa <code className="rounded bg-white/10 px-1">xdp build / apply / check</code> na plikach z <code className="rounded bg-white/10 px-1">/sdcard</code>. Patch zbudowany na telefonie otworzysz na PC i odwrotnie.</p>
            <p><b className="text-white">Natywna aplikacja</b> (APK z interfejsem) wymagałaby przepisania rdzenia (xdelta3 / HDiffPatch przez NDK + Kotlin albo Capacitor z natywną wtyczką) – to osobny projekt, rozpisany w AGENTS.md §20 jako plan.</p>
          </div>
        </article>
      </section>

      <section className="mt-10">
        <h2 className="text-2xl font-semibold text-white">Podgląd interfejsu (dane demonstracyjne)</h2>
        <p className="mt-1 text-sm text-slate-400">To ta sama aplikacja React z atrapą backendu (<code>src/lib/mock.ts</code>) – prawdziwe patchowanie działa w programie desktopowym lub przez <code>xdp</code>.</p>
        <iframe src="/preview/index.html" title="Podgląd XDelta Folder Patcher" className="mt-4 h-[760px] w-full rounded-2xl border border-white/10 bg-[#070b17]" />
      </section>

      <section className="mt-10">
        <h2 className="text-2xl font-semibold text-white">Pliki projektu ({files.length})</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {groups.map(([group, items]) => (
            <details key={group} className="rounded-2xl border border-white/10 bg-slate-900/70 p-4" open={group === "(korzeń)"}>
              <summary className="cursor-pointer text-sm font-semibold text-white">
                {group} <span className="font-normal text-slate-400">· {items.length} plików · {formatSize(items.reduce((s, f) => s + f.size, 0))}</span>
              </summary>
              <ul className="mt-3 space-y-1 font-mono text-xs text-slate-300">
                {items.map((f) => (
                  <li key={f.path} className="flex justify-between gap-3">
                    <span className="truncate">{f.path}</span>
                    <span className="shrink-0 text-slate-500">{formatSize(f.size)}</span>
                  </li>
                ))}
              </ul>
            </details>
          ))}
        </div>
      </section>

      <footer className="mt-12 border-t border-white/10 pt-6 text-sm text-slate-500">
        Program leży w podfolderze <code>xdelta-patcher/</code>; korzeń piaskownicy (Next.js + PostgreSQL) to cienka aplikacja z opisem, podglądem i pobieraniem ZIP-a (AGENTS.md §14).
      </footer>
    </main>
  );
}
