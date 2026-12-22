import { listProjectFiles, readAgents, readProjectVersion } from "@/lib/project";

export const dynamic = "force-dynamic";

const fmt = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1024 / 1024).toFixed(2)} MB`);

const NEW_IN_140 = [
  {
    title: "Motyw jasny i ciemny w Lite",
    text: "Przycisk „Motyw” w prawym górnym rogu. Pierwszy start podąża za ustawieniem Windows, wybór jest zapamiętywany. Pola, przyciski, pola wyboru i pasek tytułu rysowane są w kolorach motywu – napisy są czytelne także w stanie wyłączonym (wcześniej w ciemnym motywie znikały).",
  },
  {
    title: "Samodzielny patcher .exe",
    text: "Patch można zapisać jako program .exe z wbudowanym patchem. Odbiorca uruchamia plik, wskazuje folder z oryginałem i klika „Zastosuj” – bez osobnego patchera i bez pliku .xdp. Dostępne w Lite („Zapisz jako .exe…”) i w pełnej wersji (opcja przy budowie oraz przycisk w zakładce „Zastosuj”).",
  },
  {
    title: "Para plików dowolnego typu",
    text: "Tryb „Para plików” w zakładce „Buduj patch”: oryginał 1.txt → wynik 1.jpg. Nazwy i rozszerzenia mogą być różne; patch zapamiętuje nazwę wyniku, więc po zastosowaniu powstaje 1.jpg.",
  },
  {
    title: "Pełna wersja otwiera też patchery .exe",
    text: "Plik .exe z wbudowanym patchem można wskazać w polu „Plik patcha” – program wypakuje patch w tle.",
  },
  {
    title: "Lite zgodne ze starszym xdelta",
    text: "Flaga -a (xdelta ≥ 3.3.0) dodawana jest tylko wtedy, gdy wykryta wersja ją obsługuje.",
  },
];

const FAQ = [
  {
    q: "Czy da się zrobić patch, gdzie oryginał to 1.txt, a wynik to plik .jpg?",
    a: "Tak. xdelta pracuje na surowych bajtach, więc typ pliku nie ma znaczenia – patch to po prostu opis, jak z bajtów oryginału zrobić bajty wyniku. Dla tak różnych plików delta będzie mniej więcej wielkości docelowego JPG (nie ma wspólnych fragmentów), ale zadziała. W programie użyj trybu „Para plików”.",
  },
  {
    q: "Czy patch może być plikiem wykonawczym?",
    a: "Tak – to dokładnie funkcja „samodzielny patcher .exe”. Plik .exe = program Lite + dopisany na końcu patch + 16-bajtowa stopka (długość + znacznik XDPEXE01). Przy starcie program czyta własną stopkę, wypakowuje patch do %TEMP% i pracuje w trybie „wbudowanym”. Nie trzeba kompilatora do każdego patcha – wystarczy skopiować bajty.",
  },
  {
    q: "Jakie inne dodatkowe działania są możliwe?",
    a: "Już dziś: nowe pliki (dodawane w całości), pliki bez zmian, struktura folderów (romfs/exefs), zmiana nazwy wyniku (para plików), tryb „w miejscu” z kopią zapasową. Pomysły na dalej (opisane w AGENTS.md §10): usuwanie plików, skrypt uruchamiany po patchu, weryfikacja podpisem, tryb „klasyczny” dla pojedynczych .xdelta.",
  },
];

export default async function HomePage() {
  const [files, agents, version] = await Promise.all([listProjectFiles(), readAgents(), readProjectVersion()]);
  const total = files.reduce((a, f) => a + f.size, 0);

  return (
    <main className="mx-auto max-w-5xl px-6 py-12">
      <header className="rounded-3xl border border-white/10 bg-gradient-to-br from-violet-600/25 via-slate-900 to-cyan-600/20 p-8 sm:p-12">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-cyan-300">Wersja {version} · xdelta 3.3.0 · format .xdp v3</p>
        <h1 className="mt-3 text-4xl font-semibold leading-tight sm:text-5xl">XDelta Folder Patcher</h1>
        <p className="mt-4 max-w-2xl text-base text-slate-300">
          Patche xdelta dla całych folderów (gry, tłumaczenia, mody) z zachowaniem struktury. Pełna wersja (Electron + React) buduje i stosuje patche, wersja Lite
          (WinForms, &lt; 1 MB) stosuje je – teraz z motywem jasnym/ciemnym, patcherami .exe i trybem pary plików.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <a
            href="/api/download"
            className="rounded-xl bg-violet-500 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-900/40 transition hover:bg-violet-400"
          >
            Pobierz cały projekt (.zip)
          </a>
          <a href="#agents" className="rounded-xl border border-white/15 px-5 py-3 text-sm font-semibold text-slate-100 transition hover:bg-white/10">
            Dokumentacja (AGENTS.md)
          </a>
        </div>
        <p className="mt-4 text-xs text-slate-400">
          Po rozpakowaniu: <code className="rounded bg-black/40 px-1.5 py-0.5 text-slate-200">build.bat</code> (menu: pełna / Lite / obie),{" "}
          <code className="rounded bg-black/40 px-1.5 py-0.5 text-slate-200">build-lite.bat</code> (sama Lite, bez Node.js),{" "}
          <code className="rounded bg-black/40 px-1.5 py-0.5 text-slate-200">run.bat</code> (uruchomienie ze źródeł).
        </p>
      </header>

      <section className="mt-10">
        <h2 className="text-2xl font-semibold">Nowości w {version}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {NEW_IN_140.map((n) => (
            <article key={n.title} className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <h3 className="text-base font-semibold text-slate-50">{n.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">{n.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <h2 className="text-2xl font-semibold">Pytania i odpowiedzi</h2>
        <div className="mt-4 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="group rounded-2xl border border-white/10 bg-slate-900/70 p-5" open>
              <summary className="cursor-pointer list-none text-base font-medium text-slate-50">{f.q}</summary>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <div className="flex items-end justify-between gap-4">
          <h2 className="text-2xl font-semibold">Pliki projektu</h2>
          <p className="text-xs text-slate-400">
            {files.length} plików · {fmt(total)}
          </p>
        </div>
        <ul className="mt-4 grid gap-x-6 gap-y-1 rounded-2xl border border-white/10 bg-slate-900/70 p-5 font-mono text-xs text-slate-300 sm:grid-cols-2">
          {files.map((f) => (
            <li key={f.rel} className="flex justify-between gap-3">
              <span className="truncate">{f.rel}</span>
              <span className="shrink-0 text-slate-500">{fmt(f.size)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section id="agents" className="mt-10">
        <h2 className="text-2xl font-semibold">AGENTS.md</h2>
        <p className="mt-1 text-sm text-slate-400">Żywa dokumentacja: budowa, format .xdp, kanały IPC, wersja Lite, dziennik zmian.</p>
        <pre className="mt-4 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-2xl border border-white/10 bg-black/40 p-5 text-xs leading-relaxed text-slate-300">
          {agents}
        </pre>
      </section>

      <footer className="mt-12 text-center text-xs text-slate-500">Projekt desktopowy (Windows x64) · podgląd i pobieranie przez aplikację webową</footer>
    </main>
  );
}
