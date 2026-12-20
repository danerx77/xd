# AGENTS.md — XDelta Folder Patcher

> **ZASADA NR 1:** ten plik jest dokumentacją „żywą”. Każda zmiana w kodzie, strukturze plików, formacie patcha,
> kanałach IPC, opcjach lub skryptach `.bat` **musi** być od razu odzwierciedlona tutaj (sekcje poniżej + „Dziennik zmian”).
> Jeśli zmieniasz kod, a nie zmieniasz tego pliku — zadanie jest niedokończone.

---

## 1. Cel programu

Nowoczesne GUI (Electron + React) do **masowego tworzenia i stosowania patchy xdelta dla całych folderów**
(np. poprawki do gier, tłumaczenia, mody) – z zachowaniem struktury folderów i podfolderów.
Inspiracja: [DeltaPatcher](https://github.com/marco-calautti/DeltaPatcher) (GUI do xdelta, ale tylko pojedyncze pliki)
oraz silnik [xdelta](https://github.com/jmacd/xdelta) (VCDIFF / RFC 3284). Ten projekt rozszerza ideę na **wiele plików naraz**.

Dwie zakładki:

| Zakładka | Wejście | Wynik |
|---|---|---|
| **Zastosuj patch** | plik `.xdp` + folder główny (oryginał) + miejsce zapisu | zmodyfikowane pliki w tej samej strukturze folderów |
| **Buduj patch** | folder ze zmodyfikowanymi plikami + folder główny oryginału | jeden plik `.xdp` |

### Kluczowe funkcje
- Przeciąganie folderów/plików (drag & drop) lub wybór dialogiem albo wklejenie ścieżki.
- **Automatyczne odnajdywanie oryginałów** po nazwie i strukturze folderów (patrz §5) – także gdy folder zmodyfikowany ma inny
  poziom zagnieżdżenia niż oryginał.
- Weryfikacja SHA-256 pliku źródłowego przed i wyniku po patchowaniu; wykrywanie „już załatane” i „zła wersja pliku”.
- Tryby zapisu: **nowy folder** (struktura zachowana) albo **w miejscu** (z kopią zapasową w `_xdp_backup/<data>`).
- Nowe pliki (bez odpowiednika w oryginale) trafiają do patcha w całości.
- Postęp, anulowanie, dziennik zdarzeń, odznaczanie pojedynczych plików przed budową patcha.
- Opcje xdelta: poziom kompresji 0–9, kompresja wtórna, okno źródła `-B` (duże pliki), Adler32.

---

## 2. Struktura repozytorium

```
.
├── AGENTS.md                 ← ten plik (dokumentacja, MUSI być aktualizowana)
├── build.bat                 ← buduje EXE (npm install → xdelta → vite build → electron-builder) → release\
├── run.bat                   ← uruchamia program ze źródeł (run.bat rebuild = wymuś przebudowę UI)
├── electron-builder.yml      ← konfiguracja pakowania EXE (package.json nie jest ręcznie edytowany)
├── index.html                ← wejście Vite (tytuł: XDelta Folder Patcher)
├── package.json / lock       ← zależności (electron, electron-builder – dev; yazl, yauzl – runtime)
├── vite.config.ts            ← Vite + React + Tailwind 4 + vite-plugin-singlefile (NIE edytować)
├── bin/
│   └── xdelta3.exe           ← oficjalny xdelta 3.1.0 x86_64 (pobierany przez scripts/get-xdelta.cjs)
├── build/
│   └── icon.png              ← ikona aplikacji 1024×1024
├── scripts/
│   ├── get-xdelta.cjs        ← pobiera xdelta3.exe z github.com/jmacd/xdelta-gpl (v3.1.0) do bin/
│   └── selftest.cjs          ← test rdzenia bez Electrona: node scripts/selftest.cjs
├── electron/                 ← część desktopowa (CommonJS, rozszerzenie .cjs bo package.json ma "type":"module")
│   ├── main.cjs              ← okno, dialogi, IPC, jedno zadanie naraz, ustawienia (userData/settings.json)
│   ├── preload.cjs           ← contextBridge: window.xdp { call, on, getPathForFile }
│   └── core/                 ← logika patchowania (bez zależności od Electrona)
│       ├── index.cjs         ← publiczne API rdzenia
│       ├── util.cjs          ← skan folderów, SHA-256, ignorowanie, safeJoin, ścieżki ASCII dla xdelta, anulowanie
│       ├── xdelta.cjs        ← lokalizacja i uruchamianie xdelta3 (encode/decode przez stdin/stdout)
│       ├── match.cjs         ← dopasowywanie plików po strukturze folderów (+ „głosowanie” przesunięcia prefiksu)
│       ├── patchfile.cjs     ← format .xdp (ZIP store + manifest.json): zapis i odczyt
│       ├── build.cjs         ← analiza + budowanie patcha
│       └── apply.cjs         ← inspekcja, analiza i stosowanie patcha
└── src/                      ← interfejs React + Tailwind
    ├── main.tsx, index.css
    ├── App.tsx               ← nagłówek, zakładki, status xdelta, ładowanie ustawień
    ├── tabs/
    │   ├── ApplyTab.tsx      ← zakładka „Zastosuj patch”
    │   └── BuildTab.tsx      ← zakładka „Buduj patch”
    ├── components/
    │   ├── ui.tsx            ← Card, Button, Badge, Switch, ProgressBar, Stat, Select
    │   ├── PathPicker.tsx    ← pole wyboru ścieżki z drag&drop
    │   ├── FileTable.tsx     ← tabela z wyszukiwaniem, filtrami statusów, zaznaczaniem i „pokaż więcej”
    │   ├── ProgressPanel.tsx ← panel postępu (+ Anuluj) i dziennik zdarzeń
    │   └── BuildOptionsPanel.tsx ← opcje xdelta / dopasowania / ignorowania
    ├── lib/
    │   ├── types.ts          ← wszystkie typy (kontrakt UI ↔ backend)
    │   ├── bridge.ts         ← typowane API do backendu (window.xdp albo mock)
    │   ├── mock.ts           ← atrapa backendu dla podglądu w przeglądarce (dane demo)
    │   ├── useJob.ts         ← hook: postęp, log, flaga „w toku” dla jednego zadania
    │   └── format.ts         ← formatowanie rozmiarów, czasu, ścieżek
    └── utils/cn.ts
```

---

## 3. Budowanie i uruchamianie

### Wymagania
Windows 10/11, [Node.js LTS](https://nodejs.org/) (≥ 18), dostęp do internetu przy pierwszym uruchomieniu
(npm + pobranie Electrona i xdelta3.exe).

### `run.bat` – uruchomienie programu
1. sprawdza Node.js, 2. `npm install` jeśli brak `node_modules\electron`, 3. pobiera `bin\xdelta3.exe` jeśli brak,
4. buduje interfejs (`npm run build`) jeśli brak `dist\index.html` (lub argument `rebuild`), 5. `electron electron\main.cjs`.

### `build.bat` – budowa EXE
`npm install` → `node scripts\get-xdelta.cjs` → `npm run build` (Vite → `dist/index.html`, jeden plik dzięki singlefile) →
`electron-builder --win --x64 --config electron-builder.yml`.
Wynik: **`release\XDelta-Folder-Patcher-<wersja>-portable.exe`** (pojedynczy, przenośny EXE).
`xdelta3.exe` jest dołączany jako `extraResources` (`resources\bin\xdelta3.exe`) – poza archiwum asar.
Gdyby electron-builder zgłosił błąd „symbolic link”: włącz *Tryb dewelopera* w Windows lub uruchom jako Administrator.

### Zmiana wersji / nazwy / ikony
- nazwa/ID/ikona/cel: `electron-builder.yml`,
- wersja: pole `version` w `package.json` (jedyna dopuszczalna ręczna zmiana – przez `npm version`).

### Test rdzenia (bez GUI)
`node scripts/selftest.cjs` (wymaga xdelta3 w `bin/`, w PATH albo `XDELTA3_PATH=/ścieżka/do/xdelta3`).
Testuje: dopasowanie po przesuniętej strukturze, budowę, stosowanie (nowy folder / w miejscu), kopię zapasową,
wykrycie „już załatane” i „zła wersja”. `XDP_FORCE_ASCII=1` symuluje ścieżki ASCII-safe z Windows.

### Podgląd UI w przeglądarce
`npm run dev` / `npm run build` – bez Electrona `window.xdp` nie istnieje, więc `bridge.ts` używa `mock.ts`
(dane demonstracyjne + baner „Podgląd w przeglądarce”).

---

## 4. Architektura

```
React UI (src/)  ──bridge.ts──►  window.xdp (preload.cjs)  ──IPC──►  main.cjs  ──►  electron/core/*  ──spawn──►  xdelta3(.exe)
```

- **Izolacja:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. Renderer ma dostęp tylko do białej listy
  kanałów z `preload.cjs`.
- **Koperta odpowiedzi:** każdy handler IPC zwraca `{ ok:true, data }` albo `{ ok:false, error, cancelled }`;
  `bridge.ts` zamienia to na wyjątek `BridgeError`.
- **Jedno zadanie naraz:** `runJob()` w `main.cjs` (analiza / budowa / stosowanie). Zdarzenia `job:progress` i `job:log`
  wysyłane są do okna; `job:cancel` ustawia flagę w kontekście i zabija proces xdelta3.
- **Ustawienia:** `userData/settings.json` (ostatnie foldery, opcje, tryb zapisu).

### Kanały IPC (`electron/preload.cjs` ↔ `main.cjs`)
| Kanał | Opis |
|---|---|
| `app:info`, `xdelta:info` | wersja aplikacji; ścieżka i wersja xdelta3 |
| `settings:get`, `settings:set` | ustawienia trwałe |
| `dialog:folder`, `dialog:openPatch`, `dialog:savePatch` | systemowe okna wyboru |
| `fs:stat` | sprawdzenie, czy upuszczona ścieżka to plik/folder |
| `shell:open`, `shell:show` | otwórz folder / pokaż plik w eksploratorze |
| `build:analyze`, `build:run` | analiza dopasowania / budowa patcha |
| `apply:inspect`, `apply:analyze`, `apply:run` | informacje o patchu / analiza / stosowanie |
| `job:cancel` | anulowanie bieżącego zadania |
| zdarzenia `job:progress`, `job:log` | postęp `{stage,label,file,fileIndex,fileCount,fileFrac,overall}` i log `{level,message,time}` |

### Wywołanie xdelta (`core/xdelta.cjs`)
- encode: `xdelta3 -e -c -f -<0..9> [-n] [-S <sec>] [-B <bajty>] -s <źródło>`  (wejście: stdin = plik nowy, wyjście: stdout = delta)
- decode: `xdelta3 -d -c -f [-S …] [-B <bajty>] -s <źródło>`  (wejście: stdin = delta ze strumienia ZIP, wyjście: stdout = wynik)
- Dane idą **strumieniami** (stdin/stdout): mamy postęp w bajtach, zero plików tymczasowych dla wejścia i brak problemów
  ze znakami narodowymi w ścieżkach `xdelta3.exe` (MinGW używa WinAPI ANSI). Jedyna ścieżka podawana jako argument to źródło `-s`;
  jeśli zawiera znaki spoza ASCII (Windows), tworzony jest twardy link (albo kopia) w folderze ASCII (`util.prepareSource`).
- Wynik jest hashowany SHA-256 „w locie” (Transform na stdout) i porównywany z manifestem.
- Przy dekodowaniu `-B` ≥ wartości użytej przy budowie (zapisanej w manifeście, min. 64 MB) – wymóg xdelta.
- Binarka jest szukana: `XDELTA3_PATH` → `resources/bin/` → `<projekt>/bin/` → `cwd/bin/` → PATH.

---

## 5. Dopasowywanie plików po strukturze (`core/match.cjs`)

Dla pliku o ścieżce względnej `A` szukamy w drugim drzewie pliku o tej samej nazwie (bez rozróżniania wielkości liter)
i **najdłuższym wspólnym „ogonie” ścieżki** (liczonym w segmentach):

```
zmodyfikowany: MojeZmiany/Gra/data/maps/level1.bin
oryginał:      data/maps/level1.bin                 → wspólny ogon = 3 segmenty → dopasowanie „po strukturze”
```

Statusy: `exact` (identyczna ścieżka), `suffix` (dopasowanie po ogonie), `ambiguous` (kilku równorzędnych kandydatów),
`new` / `missing` (brak odpowiednika). Flaga `weak` = dopasowano wyłącznie po nazwie pliku (1 segment) – UI ostrzega.

Rozstrzyganie niejednoznaczności: każde jednoznaczne dopasowanie „głosuje” na przesunięcie prefiksów
`(prefiks_A → prefiks_B)`; przy remisie wygrywa kandydat z największą liczbą głosów. Najczęstsze przesunięcie służy też do ustalenia
ścieżki **nowych plików** (`mapPath`). Opcja „Inteligentne dopasowanie po strukturze” (`allowSuffix`) wyłącza tryb `suffix`
(zostaje tylko identyczna ścieżka).

- **Budowa:** A = plik zmodyfikowany, drzewo = oryginał. W patchu zapisywana jest ścieżka **oryginału** (`storePath`).
- **Stosowanie:** A = ścieżka z patcha, drzewo = folder główny wskazany przez użytkownika. Plik wynikowy trafia pod ścieżkę
  **znalezioną w folderze głównym** (`outRel`) – dzięki temu struktura odpowiada folderowi użytkownika.

---

## 6. Format pliku `.xdp`

Zwykły **ZIP bez kompresji danych** (xdelta już kompresuje; ZIP64 automatycznie > 4 GB; można go otworzyć 7-Zipem):

```
manifest.json
d/000001.xdelta    ← delta VCDIFF dla pliku zmodyfikowanego
a/000002.bin       ← pełna kopia pliku nowego
```

`manifest.json`:
```jsonc
{
  "format": "xdelta-folder-patch", "version": 1,
  "name": "…", "description": "…", "createdAt": "ISO", "createdWith": "XDelta Folder Patcher x.y.z", "xdelta": "3.1.0",
  "options": { "level": 6, "secondary": "default", "checksum": true, "srcWindowMB": 64 },
  "files": [
    { "id": 1, "path": "data/maps/level1.bin", "type": "delta", "entry": "d/000001.xdelta",
      "sourceSize": 0, "sourceSha256": "…", "targetSize": 0, "targetSha256": "…", "patchSize": 0 },
    { "id": 2, "path": "data/new.dat", "type": "add", "entry": "a/000002.bin",
      "targetSize": 0, "targetSha256": "…", "patchSize": 0 }
  ]
}
```
Zasady kompatybilności: nowszy `version` niż obsługiwany → czytelny błąd. Ścieżki z manifestu są walidowane
(`util.safeJoin`: brak `..`, dysków, ścieżek absolutnych). Zmiana formatu = podniesienie `VERSION` w `patchfile.cjs` + opis tutaj.

---

## 7. Przepływy

### Buduj patch (`core/build.cjs`)
1. Skan obu folderów (z filtrem ignorowanych wzorców, domyślnie `Thumbs.db`, `desktop.ini`, `.DS_Store`).
2. `matchAll` → wiersze (`exact/suffix/ambiguous/new`). UI pokazuje podgląd; użytkownik może odznaczyć pliki.
3. Dla każdego pliku: `new` (albo oryginał o rozmiarze 0) → typ `add`; w przeciwnym razie SHA-256 oryginału i zmodyfikowanego –
   jeśli równe → pominięty („bez zmian”); inaczej `xdelta encode` do katalogu roboczego `.xdp-work-*` obok pliku wyjściowego.
4. Jakikolwiek błąd pliku → **patch nie jest zapisywany** (brak cichych, niepełnych patchy).
5. Zapis ZIP (`patchfile.writePatch`) do `*.tmp` i zmiana nazwy na docelową. Katalog roboczy jest usuwany.

### Zastosuj patch (`core/apply.cjs`)
1. Odczyt manifestu, skan folderu głównego, dopasowanie wpisów `delta`; wpisy `add` mapowane przesunięciem prefiksu.
2. Dla `delta`: SHA-256 źródła → (= `targetSha256` ⇒ „już załatany”; ≠ `sourceSha256` ⇒ „zła wersja”, pominięty, chyba że
   włączono „Ignoruj niezgodność”) → `xdelta decode` (delta czytana strumieniem z ZIP) do pliku tymczasowego → weryfikacja SHA-256 wyniku.
3. Zapis: tryb **folder** – `<wyjście>/<outRel>`; tryb **inplace** – oryginał do `<root>/_xdp_backup/<RRRRMMDD-GGMMSS>/<outRel>`
   (jeśli kopia włączona), potem nowy plik na miejsce (przy błędzie następuje przywrócenie).
4. Raport: załatane / nowe / już załatane / brak źródła / zła wersja / błędy.

---

## 8. Konwencje dla osób (i agentów) zmieniających kod

- Logika patchowania **tylko** w `electron/core/*.cjs` (bez importów z `electron`), żeby dało się ją testować `selftest.cjs`.
- Nowy kanał IPC: dodaj w `main.cjs` (`handle(...)`), w białej liście `preload.cjs`, w `bridge.ts`, w `mock.ts` i w tabeli §4.
- Nowe pola wyników/analiz: zaktualizuj `src/lib/types.ts` oraz `mock.ts`.
- Nie edytuj ręcznie `package.json` (zależności tylko przez `npm install`) ani `vite.config.ts`.
- Nowe pliki w `electron/` używają rozszerzenia `.cjs`.
- Po zmianach: `npx tsc --noEmit`, `node scripts/selftest.cjs`, `npm run build`.
- Teksty UI są po polsku.
- Pliki `.bat` zapisuj z końcami linii CRLF i bez polskich znaków w komunikatach (kodowanie konsoli).

## 9. Znane ograniczenia / pomysły na rozwój
- Brak obsługi usuwania plików (patch tylko dodaje/zmienia).
- Brak wsparcia dla pojedynczych plików `.xdelta` z DeltaPatchera/xdelta CLI (można dodać tryb „klasyczny”).
- Tylko Windows x64 w paczce EXE (kod działa też na Linux/macOS, jeśli dostępny jest `xdelta3` w PATH).
- Plik źródłowy o nazwie spoza ASCII na Windows jest linkowany/kopiowany do folderu ASCII (kopia przy innym wolumenie).
- Aplikacja nie jest podpisana cyfrowo (SmartScreen może ostrzegać).

## 10. Dziennik zmian
- **1.0.0** – pierwsza wersja: zakładki „Zastosuj patch” i „Buduj patch”, format `.xdp` v1, dopasowanie po strukturze,
  tryby zapisu (nowy folder / w miejscu z kopią), weryfikacja SHA-256, `build.bat`, `run.bat`, selftest.
