# AGENTS.md — XDelta Folder Patcher

> **ZASADA NR 1:** ten plik jest dokumentacją „żywą”. Każda zmiana w kodzie, strukturze plików, formacie patcha,
> kanałach IPC, opcjach lub skryptach `.bat` **musi** być od razu odzwierciedlona tutaj (sekcje poniżej + „Dziennik zmian”).
> Jeśli zmieniasz kod, a nie zmieniasz tego pliku — zadanie jest niedokończone.

Aktualna wersja: **1.7.0** · silnik: **xdelta 3.3.0** · format patcha: **`.xdp` v1–v4** (v4 = sumy dodatkowe; pola `standalone`/`requiresOriginal` bez zmiany wersji)

---

## 1. Cel programu

Nowoczesne GUI do **masowego tworzenia i stosowania patchy xdelta dla całych folderów**
(np. poprawki do gier, tłumaczenia, mody) – z zachowaniem struktury folderów i podfolderów.
Inspiracja: [DeltaPatcher](https://github.com/marco-calautti/DeltaPatcher) (GUI do xdelta, ale tylko pojedyncze pliki)
oraz silnik [xdelta](https://github.com/jmacd/xdelta) (VCDIFF / RFC 3284). Ten projekt rozszerza ideę na **wiele plików naraz**.

### Trzy wersje programu (wybór w `build.bat`; obie Lite buduje też `build-lite.bat` – bez Node.js)

| Wersja | Technologia | Co potrafi | Rozmiar EXE |
|---|---|---|---|
| **Pełna** | Electron + React (katalog `electron/`, `src/`) | buduje **i** stosuje patche, podgląd dopasowania, filtry, log, zakładka „Sumy kontrolne” | duży (portable, ok. 100 MB) |
| **Lite** | WinForms C# (`lite/XdpLite.cs`), wbudowany `xdelta3.exe` | stosuje **i buduje** patche (okno „Buduj patch…”: foldery i pary plików, tryb „tylko zmodyfikowane pliki”, sumy), samodzielne `.exe`, „Sprawdź patch”, motyw jasny/ciemny | ok. 0,45 MB |
| **Lite Mini** (`/define:APPLY_ONLY`) | ten sam `lite/XdpLite.cs` | **tylko stosuje** patche `.xdp`/`.exe`, sprawdza integralność, zapisuje samodzielne `.exe`; **interfejs z samymi krótkimi napisami** (bez opisów i podpowiedzi) | ok. 0,42 MB |

Obie wersje Lite mają **ikonę** (`lite/icon.ico` → `/win32icon` w pliku `.exe` + ikona obu okien: `AppIcon`) i **normalne okno wyboru folderu** Windows (`FolderPicker`, §8).

Pełna wersja ma trzy zakładki (Zastosuj, Buduj, Sumy kontrolne); dwie główne:

| Zakładka | Wejście | Wynik |
|---|---|---|
| **Zastosuj patch** | plik `.xdp` + folder główny (oryginał) + miejsce zapisu | zmodyfikowane pliki w tej samej strukturze folderów |
| **Buduj patch** | folder ze zmodyfikowanymi plikami + folder główny oryginału + **folder wyjściowy** | jeden plik `.xdp` zapisany w folderze wyjściowym |

### Kluczowe funkcje
- **Samodzielny patcher `.exe` (1.4.0)**: plik `.exe` = program Lite + dopisany patch `.xdp` + stopka (§6a). Tworzy go pełna wersja (opcja „Utwórz też samodzielny plik .exe”
  przy budowie, przycisk „Zapisz jako .exe…” w zakładce „Zastosuj”) oraz sama Lite („Zapisz jako .exe…”). Uruchomiony `.exe` wczytuje wbudowany patch – użytkownik
  wskazuje tylko folder główny i miejsce zapisu. Pełna i Lite potrafią też *otworzyć* taki `.exe` w polu „Plik patcha” (patch jest wypakowywany do `%TEMP%`).
- **Para plików (1.4.0)**: w zakładce „Buduj patch” tryb „Para plików” – dwa pojedyncze pliki dowolnego typu (np. `1.txt` → `1.jpg`); dopasowanie wprost, bez względu na nazwę
  i rozszerzenie. W patchu `path` = nazwa oryginału, `outPath` = nazwa wyniku, więc po zastosowaniu (tryb „nowy folder”) powstaje plik o nowej nazwie. xdelta działa na bajtach –
  przy zupełnie różnych typach delta ma rozmiar ≈ pliku docelowego, ale działa i jest weryfikowana SHA-256.
- **Motyw jasny/ciemny w Lite (1.4.0)**: patrz §8.
- Przeciąganie folderów/plików (drag & drop) lub wybór dialogiem albo wklejenie ścieżki.
- **Automatyczne odnajdywanie oryginałów** po nazwie i strukturze folderów (patrz §5) – także gdy folder zmodyfikowany ma inny
  poziom zagnieżdżenia niż oryginał.
- Weryfikacja SHA-256 pliku źródłowego przed i wyniku po patchowaniu; wykrywanie „już załatane” i „zła wersja pliku”.
- Tryby zapisu: **nowy folder** (struktura zachowana) albo **w miejscu** (z kopią zapasową w `_xdp_backup/<data>`).
- Nowe pliki (bez odpowiednika w oryginale) trafiają do patcha w całości.
- **Pliki bez zmian** (identyczne z oryginałem, SHA-256): wykrywane już w podglądzie (osobny filtr/licznik „Bez zmian”),
  po budowie widoczna **lista tych plików**; checkbox **„Dołącz pliki bez zmian”** dodaje je do patcha jako pełne kopie
  (wpis `add` + `identical:true`). Pojedyncze pliki można zaznaczać/odznaczać w tabeli.
- **Folder główny w patchu**: checkbox **„Dołącz wskazany folder główny”** zapisuje w patchu nazwę wskazanego folderu ze zmodyfikowanymi
  plikami (`rootFolder`). Przy stosowaniu w trybie „nowy folder” wynik trafia do `<wyjście>/<rootFolder>/…`
  (checkbox „Odtwórz folder główny z patcha” pozwala to wyłączyć).
- **Struktura folderu zmodyfikowanego (v3, `outPath`)**: w patchu zapisywana jest dla każdego pliku jego ścieżka z folderu zmodyfikowanego
  (np. `romfs/bin/appli/x.arc`, `exefs/main.npdm`) – osobno od ścieżki **oryginału** (`path`), która służy tylko do znalezienia pliku źródłowego.
  Dzięki temu po zastosowaniu patcha w trybie „nowy folder” powstaje **dokładnie ta sama struktura** (`romfs/` + `exefs/`), a nie `bin/` + `exefs/`
  (wcześniej prefiks, który odpowiadał „korzeniowi” oryginału – np. `romfs/` – był gubiony). Przełączniki: „Zachowaj strukturę folderu zmodyfikowanego”
  (budowa, domyślnie włączone) i „Odtwórz strukturę folderu z patcha” (stosowanie).
- **Folder wyjściowy patcha** (zakładka „Buduj”): wybór **folderu** (`PathPicker`) + osobne pole **nazwy pliku** (`.xdp` dopisywane automatycznie)
  + przycisk **„Zapisz jako…”** (standardowe okno zapisu: folder i nazwa naraz). Po kliknięciu „Buduj” nie ma dodatkowego okna zapisu.
- **„Wyczyść wszystko”** (obie zakładki, na górze lewej kolumny): zeruje wskazane ścieżki, nazwę/opis, podgląd, wynik, postęp i dziennik
  (`useJob.reset()`); unieważnia też trwającą analizę (`seq.current++`). W Lite – przycisk obok „Anuluj”.
- Postęp, anulowanie, dziennik zdarzeń, odznaczanie pojedynczych plików przed budową patcha.
- Opcje xdelta: poziom kompresji 0–9, kompresja wtórna, okno źródła `-B` (duże pliki), Adler32.

---

## 2. Struktura repozytorium

```
.
├── AGENTS.md                 ← ten plik (dokumentacja, MUSI być aktualizowana)
│                               (w repozytorium GitHub – `danerx77/xd` – ten projekt leży w folderze `7/`; w piaskownicy webowej korzeń projektu = korzeń piaskownicy, patrz §14)
├── build.bat                 ← menu: [1] pełna (Electron) / [2] Lite / [3] Lite Mini / [4] wszystkie → release\
│                               (też: build.bat full | lite | mini | all); odporny na błędy – patrz §3
├── build-lite.bat            ← SAME wersje Lite, bez Node.js (woła scripts\build-lite.ps1): lite | mini | both → release\XDelta-Patcher-Lite-<wersja>.exe / XDelta-Patcher-Mini-<wersja>.exe
├── run.bat                   ← uruchamia pełny program ze źródeł (run.bat rebuild = wymuś przebudowę UI)
├── electron-builder.yml      ← konfiguracja pakowania pełnego EXE (package.json nie jest ręcznie edytowany)
├── index.html                ← wejście Vite (tytuł: XDelta Folder Patcher)
├── package.json / lock       ← zależności (electron, electron-builder – dev; yazl, yauzl – runtime)
├── vite.config.ts            ← Vite + React + Tailwind 4 + vite-plugin-singlefile (NIE edytować)
├── bin/                      ← (poza gitem) xdelta3.exe 3.3.0 + xdelta3.version – pobiera scripts/get-xdelta.cjs
├── build/
│   └── icon.png              ← ikona aplikacji 1024×1024 (pełna wersja)
├── scripts/
│   ├── get-xdelta.cjs        ← pobiera xdelta3.exe z github.com/jmacd/xdelta (v3.3.0, windows-x86_64) do bin/ (pełna wersja, Node)
│   ├── build-lite.ps1        ← budowa Lite/Mini bez Node.js (`-Variant lite|mini|both|stub`): wersja z package.json, pobranie xdelta3.exe, `Ensure-Icon` (generuje lite\icon.ico z build\icon.png, gdy brak),
│   │                           csc.exe (Mini = `/define:APPLY_ONLY`, ikona `/win32icon:lite\icon.ico`) → release\ + kopie do bin\XdpLite.exe / bin\XdpApply.exe (wzorce patcherów .exe) (ASCII, ścieżki względne)
│   ├── selftest.cjs          ← test rdzenia bez Electrona (+ para plików, samodzielny .exe, lint skryptów .bat/.ps1): node scripts/selftest.cjs
│   └── litetest/             ← test silnika Lite pod .NET 8 (Linux/macOS/Windows): run.sh, gen.cjs (fixture z patchem z Node), Test.cs, Shim.cs
├── lite/                     ← WERSJA MINIMALISTYCZNA (tylko stosowanie patchy)
│   ├── XdpLite.cs            ← jeden plik C# 5: Engine (logika, odpowiednik electron/core/apply+match+patchfile+exe+checksum) + WinForms UI (motyw jasny/ciemny, FolderPicker, AppIcon); `#if APPLY_ONLY` = Mini
│   └── icon.ico              ← ikona EXE i okien Lite/Mini (7 rozmiarów 16–256 px, przezroczyste rogi; z build\icon.png). `build-lite.ps1` wstawia ją przez /win32icon
├── electron/                 ← część desktopowa pełnej wersji (CommonJS, .cjs bo package.json ma "type":"module")
│   ├── main.cjs              ← okno, dialogi, IPC, jedno zadanie naraz, ustawienia (userData/settings.json)
│   ├── preload.cjs           ← contextBridge: window.xdp { call, on, getPathForFile }
│   └── core/                 ← logika patchowania (bez zależności od Electrona)
│       ├── index.cjs         ← publiczne API rdzenia
│       ├── util.cjs          ← skan folderów, SHA-256, ignorowanie, safeJoin, ścieżki ASCII dla xdelta, anulowanie
│       ├── xdelta.cjs        ← lokalizacja i uruchamianie xdelta3 (encode/decode przez stdin/stdout, flaga -a dla ≥ 3.3)
│       ├── match.cjs         ← dopasowywanie plików po strukturze folderów (+ „głosowanie” przesunięcia prefiksu)
│       ├── checksum.cjs      ← (1.5.0) sumy CRC-32/MD5/SHA-1/SHA-256/SHA-512 w jednym przebiegu, listy sum, weryfikacja
│       ├── patchfile.cjs     ← format .xdp (ZIP store + manifest.json): zapis i odczyt
│       ├── build.cjs         ← analiza (+ wykrywanie plików bez zmian, tryb pary plików) + budowanie patcha (+ opcjonalny .exe)
│       ├── exe.cjs           ← samodzielny patcher .exe: stopka `XDPEXE01`, `makeExe`, `extractPayload`, `findStub` (wzorzec XdpLite.exe)
│       └── apply.cjs         ← inspekcja, analiza i stosowanie patcha
└── src/                      ← interfejs React + Tailwind (pełna wersja)
    ├── main.tsx, index.css
    ├── App.tsx               ← nagłówek, zakładki, status xdelta, ładowanie ustawień
    ├── tabs/
    │   ├── ApplyTab.tsx      ← zakładka „Zastosuj patch”
    │   ├── ChecksumTab.tsx   ← (1.5.0) zakładka „Sumy kontrolne”
    │   └── BuildTab.tsx      ← zakładka „Buduj patch” (foldery, folder wyjściowy, „Zawartość patcha”, lista plików bez zmian)
    ├── components/
    │   ├── ui.tsx            ← Card, Button, Badge, Switch, Checkbox, ProgressBar, Stat, Select
    │   ├── PathPicker.tsx    ← pole wyboru ścieżki z drag&drop
    │   ├── FileTable.tsx     ← tabela z wyszukiwaniem, filtrami statusów, zaznaczaniem i „pokaż więcej”
    │   ├── ProgressPanel.tsx ← panel postępu (+ Anuluj) i dziennik zdarzeń
    │   └── BuildOptionsPanel.tsx ← opcje xdelta / dopasowania / ignorowania (+ domyślne wartości BuildOptions)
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
Windows 10/11 x64, [Node.js LTS](https://nodejs.org/) (≥ 18), dostęp do internetu przy pierwszym uruchomieniu
(npm + pobranie Electrona i xdelta3.exe). **Wersja Lite nie wymaga Node.js ani npm**: kompiluje ją `csc.exe`, który jest częścią Windowsa
(.NET Framework 4.x), a `xdelta3.exe` pobiera PowerShell (`scripts\build-lite.ps1`, wbudowany w Windows 10/11) – nic więcej nie trzeba instalować.
xdelta 3.3.0 wymaga Windows 8 lub nowszego.

### `build.bat` – budowa EXE (wybór wersji)
`build.bat` bez argumentu pokazuje menu; można też podać argument `full`, `lite`, `mini` albo `all`.

| Wybór | Kroki | Wynik w `release\` |
|---|---|---|
| **1 / full** – pełna | `npm install` → `get-xdelta.cjs` → `npm run build` (Vite → `dist/index.html`, singlefile) → **budowa Mini do `bin\\XdpApply.exe`** (wzorzec patcherów .exe; błąd nie przerywa) → `electron-builder --win --x64` | `XDelta-Folder-Patcher-<wersja>-portable.exe` |
| **2 / lite** – Lite | **bez Node.js:** `scripts\\build-lite.ps1 -Variant lite` → wersja z `package.json` → pobranie `xdelta3.exe` (jeśli brak w `bin\\`) → `Ensure-Icon` → `csc.exe` (`lite\\XdpLite.cs`, `xdelta3.exe` jako zasób, `/win32icon`) | `XDelta-Patcher-Lite-<wersja>.exe` (< 1 MB) |
| **3 / mini** – Lite Mini | jak wyżej z `-Variant mini` (`/define:APPLY_ONLY`) | `XDelta-Patcher-Mini-<wersja>.exe` (< 1 MB) |
| **4 / all** | wszystkie ścieżki po kolei | trzy pliki |

`xdelta3.exe` (oraz opcjonalnie `XdpLite.exe`) jest w wersji pełnej dołączany jako `extraResources` (`resources\bin\…`, filtr w `electron-builder.yml` – brak `XdpLite.exe` nie jest błędem) – poza archiwum asar;
w wersji Lite jest **zasobem osadzonym w EXE** (rozpakowywany do `%TEMP%\XDeltaPatcherLite-<wersja>\`).
Wersja programu pochodzi z `package.json` (zmiana przez `npm version`). `build-lite.ps1` generuje `lite\obj\AssemblyInfo.g.cs`.
**Zasady pisania `build.bat` (naprawa 1.2.0 – „Lite zamyka okno po błędzie”):**
- Przyczyna: komunikat z nawiasem `)` wewnątrz bloku `if ( … )` kończył blok → błąd składni cmd → okno zamykało się bez `pause`.
  Dlatego **nie używamy bloków `if (…)` z tekstem zawierającym nawiasy** – tylko `goto` + etykiety i jednowierszowe `if … goto`.
- Każda ścieżka błędu kończy się na `:fail` (komunikat + `pause`), a sukces na `:done` (`pause`). Wersja Lite kompiluje `csc.exe` z przekierowaniem
  do `lite\obj\csc.log`; przy błędzie log jest wypisywany na ekran.
- Po dwukliku (wykrywanie przez `%cmdcmdline%`) skrypt uruchamia się ponownie w `cmd /k` (zmienna `XDP_KEEP`), więc okno nigdy nie zniknie samo –
  nawet przy nieprzewidzianym błędzie składni.
- Komunikaty bez polskich znaków i bez nawiasów; plik zapisany z CRLF.
- **Naprawa 1.3.0 – `find: '/i': No such file or directory`:** wykrywanie dwukliku używało `find`, a gdy w `PATH` jest Git/MSYS, wygrywa uniksowy `find`.
  Teraz zawsze `"%SystemRoot%\System32\find.exe"`. **Nigdy nie wołamy narzędzi systemowych (find, sort, more…) bez pełnej ścieżki.**
- **Naprawa 1.3.0 – `error CS1566: Błąd podczas odczytu pliku zasobów „…\xdelta3.exe,xdelta3.exe”`:** argument `/resource:"bin\xdelta3.exe,xdelta3.exe"` miał
  cudzysłów wokół **całości**, więc `csc` nie rozdzielał go po przecinku i szukał pliku o nazwie z przecinkiem. Poprawna postać to
  `/resource:bin\xdelta3.exe,xdelta3.exe` (ścieżka względna bez spacji – bez cudzysłowów) albo `/resource:"ścieżka ze spacjami",nazwa` (cudzysłów tylko wokół ścieżki).
  Budowa Lite jest teraz w `scripts\build-lite.ps1` (PowerShell przekazuje tablicę argumentów, bez problemów z cudzysłowami); `selftest.cjs` pilnuje, żeby błąd nie wrócił.

### `build-lite.bat` – same wersje Lite (bez Node.js)
`build-lite.bat [lite|mini|both]` (bez argumentu – menu). Dwuklik → `scripts\build-lite.ps1 -Variant …` → `release\XDelta-Patcher-Lite-<wersja>.exe` i/lub `release\XDelta-Patcher-Mini-<wersja>.exe`. Kroki: wersja z `package.json` (`ConvertFrom-Json`) → `bin\xdelta3.exe` (pobranie z GitHuba
przez .NET `WebClient` + `ZipFile`, TLS 1.2; gdy pobranie się nie uda, a plik już jest – używa istniejącego) → szukanie `csc.exe` (`Framework64`, potem `Framework`) →
`Ensure-Icon` (gdy brak `lite\icon.ico`, generuje go z `build\icon.png` przez `System.Drawing`) → `AssemblyInfo.<wariant>.g.cs` → kompilacja → log w `lite\obj\csc.log` (przy błędzie wypisywany na ekran). Okno zawsze kończy się `pause`.
Plik `.ps1` ma być **czystym ASCII** (PowerShell 5.1 czyta pliki bez BOM jako ANSI).

Gdyby electron-builder zgłosił błąd „symbolic link”: włącz *Tryb dewelopera* w Windows lub uruchom jako Administrator.

### `run.bat` – uruchomienie pełnego programu ze źródeł
1. sprawdza Node.js, 2. `npm install` jeśli brak `node_modules\electron`, 3. `get-xdelta.cjs` (sam pomija pobieranie, gdy `bin\xdelta3.exe`
ma wersję 3.3.0), 4. buduje interfejs (`npm run build`) jeśli brak `dist\index.html` (lub argument `rebuild`), 5. `electron electron\main.cjs`.

### Test rdzenia (bez GUI)
`node scripts/selftest.cjs` (wymaga xdelta3 w `bin/`, w PATH albo `XDELTA3_PATH=/ścieżka/do/xdelta3`).
Testuje: **tryb pary plików (`1.txt` → `1.jpg`, błąd przy pliku+folderze), samodzielny `.exe` (układ bajtów, `readFooter`, `extractPayload`, ponowne użycie `.exe` jako stuba)**, dopasowanie po przesuniętej strukturze, budowę, stosowanie (nowy folder / w miejscu), kopię zapasową,
wykrycie „już załatane” i „zła wersja”, **wykrywanie plików bez zmian, ich dołączanie do patcha, folder główny (v2), zgodność wsteczną (v1)**
oraz **strukturę folderu zmodyfikowanego (v3): scenariusz `romfs/` + `exefs/` przy oryginale będącym zawartością `romfs`** (wynik ma `romfs/…` i `exefs/…`,
nie ma `bin/` obok `exefs/`; tryb „w miejscu” ignoruje strukturę; `useLayout:false` i `keepLayout:false` zachowują stare działanie).
`XDP_FORCE_ASCII=1` symuluje ścieżki ASCII-safe z Windows.

### Test wersji Lite
(1.7.0: dodatkowo cały `XdpLite.cs` z WinForms kompiluje się w obu wariantach: `dotnet build` projektu `net8.0-windows` + `EnableWindowsTargeting` + `LangVersion=5` + `Shim.cs`, z `-p:DefineConstants=APPLY_ONLY` dla Mini.)
`bash scripts/litetest/run.sh` (potrzebny .NET 8 SDK + `xdelta3` w PATH albo `XDELTA3_PATH`): wycina z `lite/XdpLite.cs` część `Engine` (do znacznika `interfejs ───`),
kompiluje ją pod .NET 8 w trybie `LangVersion=5` (to samo ograniczenie, co `csc.exe` z .NET Framework), buduje patch rdzeniem Node (`gen.cjs`: `romfs` + `exefs`,
plik bez zmian, nazwa spoza ASCII) i sprawdza bajt-w-bajt: nowy folder (+ struktura v3), w miejscu + kopia zapasowa, folder wyjściowy wewnątrz głównego (2 uruchomienia) oraz **zgodność stopki `.exe` Node ↔ Lite** (`--selfcheck` w `Test.cs`: Lite czyta `.exe` zrobiony przez Node i robi własny, który czyta Node). Test działa też ze starszym xdelta (3.1.0) – Lite dodaje `-a` tylko dla ≥ 3.3.
**Cały plik `XdpLite.cs` (z WinForms) można sprawdzić pod Linuksem**: projekt `net8.0-windows` z `EnableWindowsTargeting=true`, `LangVersion=5` i `Shim.cs`
zamiast `System.Web.Extensions` (`dotnet build` kończy się bez błędów i ostrzeżeń). Na Windows dodatkowo: `build-lite.bat` i zastosowanie patcha zbudowanego pełną wersją.

### Podgląd UI w przeglądarce
`npm run dev` / `npm run build` – bez Electrona `window.xdp` nie istnieje, więc `bridge.ts` używa `mock.ts`
(dane demonstracyjne + baner „Podgląd w przeglądarce”).

---

## 4. Architektura (pełna wersja)

```
React UI (src/)  ──bridge.ts──►  window.xdp (preload.cjs)  ──IPC──►  main.cjs  ──►  electron/core/*  ──spawn──►  xdelta3(.exe)
```

- **Izolacja:** `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`. Renderer ma dostęp tylko do białej listy
  kanałów z `preload.cjs`.
- **Koperta odpowiedzi:** każdy handler IPC zwraca `{ ok:true, data }` albo `{ ok:false, error, cancelled }`;
  `bridge.ts` zamienia to na wyjątek `BridgeError`.
- **Jedno zadanie naraz:** `runJob()` w `main.cjs` (analiza / budowa / stosowanie). Zdarzenia `job:progress` i `job:log`
  wysyłane są do okna; `job:cancel` ustawia flagę w kontekście i zabija proces xdelta3.
- **Ustawienia:** `userData/settings.json` (ostatnie foldery, folder wyjściowy patcha, opcje, tryb zapisu).

### Kanały IPC (`electron/preload.cjs` ↔ `main.cjs`)
| Kanał | Opis |
|---|---|
| `app:info`, `xdelta:info` | wersja aplikacji; ścieżka i wersja xdelta3 |
| `settings:get`, `settings:set` | ustawienia trwałe |
| `dialog:file`, `dialog:saveExe` | (1.4.0) wybór dowolnego pliku (tryb pary plików) / okno „Zapisz samodzielny patcher jako…” |
| `exe:stub`, `patch:makeExe` | (1.4.0) `exe:stub` → `{ok,path|error}` (czy jest wzorzec `XdpLite.exe`); `patch:makeExe` `{patchFile,outFile}` → `{outFile,size,stub,stubSize,patchSize}` |
| `dialog:folder`, `dialog:openPatch`, `dialog:savePatch` | systemowe okna wyboru (`dialog:savePatch` = przycisk „Zapisz jako…” w zakładce „Buduj”: zwraca pełną ścieżkę, UI rozdziela ją na folder + nazwę) |
| `fs:stat` | sprawdzenie, czy upuszczona ścieżka to plik/folder |
| `shell:open`, `shell:show` | otwórz folder / pokaż plik w eksploratorze |
| `build:analyze`, `build:run` | analiza dopasowania (+ flaga `identical`) / budowa patcha |
| `apply:inspect`, `apply:analyze`, `apply:run` | informacje o patchu / analiza / stosowanie |
| `job:cancel` | anulowanie bieżącego zadania |
| zdarzenia `job:progress`, `job:log` | postęp `{stage,label,file,fileIndex,fileCount,fileFrac,overall}` i log `{level,message,time}` |

Żądania:
- `build:analyze` / `build:run`: `{ modifiedDir, originalDir, options, [outFile, name, description, excluded[]] }`;
  `options` = `{ level, secondary, checksum, srcWindowMB, allowSuffix, includeIdentical, includeRootFolder, keepLayout, makeExe, ignore }`.
  **Tryb pary plików:** gdy `modifiedDir` i `originalDir` są *plikami*, analiza zwraca `pair:true` i jeden wiersz (`status:'exact'`, `renamed` gdy nazwy się różnią); plik + folder = błąd.
  Wynik budowy zawiera `pair`, a przy `makeExe` także `exeFile` albo `exeError` (brak stuba nie unieważnia patcha `.xdp`).
  `outFile` składa UI z **folderu wyjściowego** + **nazwy pliku** (pole w kroku 3; puste = nazwa folderu ze zmianami).
- `apply:inspect/analyze/run` przyjmują też `patchFile` wskazujący **`.exe` z wbudowanym patchem** (`main.cjs → resolvePatch` wypakowuje go do `%TEMP%\xdp-embedded-<hash>.xdp`).
- `apply:run`: `{ patchFile, rootDir, mode:'folder'|'inplace', outDir, backup, force, useRootFolder, useLayout }`.
- `apply:inspect` zwraca m.in. `hasLayout` (patch v3 z `outPath`) i `layoutTop` (foldery najwyższego poziomu, np. `["exefs","romfs"]`).

### Wywołanie xdelta (`core/xdelta.cjs`)
- encode: `xdelta3 -e -c -f [-a] -<0..9> [-n] [-S <sec>] [-B <bajty>] -s <źródło>`  (wejście: stdin = plik nowy, wyjście: stdout = delta)
- decode: `xdelta3 -d -c -f [-a] [-S …] [-B <bajty>] -s <źródło>`  (wejście: stdin = delta ze strumienia ZIP, wyjście: stdout = wynik)
- **xdelta ≥ 3.3.0 – „armor”:** od 3.3.0 xdelta domyślnie liczy BLAKE3 całego pliku i wymaga, by wejście było *seekable*
  (inaczej: `armor requires a seekable target: /dev/stdin`). Ponieważ dane idą strumieniami, program dodaje **`-a`**
  (wyłączenie armor) gdy wersja ≥ 3.3 (`xdelta.supportsNoArmor`). Spójność danych zapewnia i tak SHA-256 w manifeście.
  Starsze wersje xdelta nie znają `-a`, więc nie jest wtedy dodawane.
- Dane idą **strumieniami** (stdin/stdout): mamy postęp w bajtach, zero plików tymczasowych dla wejścia i brak problemów
  ze znakami narodowymi w ścieżkach `xdelta3.exe`. Jedyna ścieżka podawana jako argument to źródło `-s`;
  jeśli zawiera znaki spoza ASCII (Windows), tworzony jest twardy link (albo kopia) w folderze ASCII (`util.prepareSource`) –
  xdelta 3.2.1+ obsługuje Unicode, ale obejście zostaje jako zabezpieczenie.
- Wynik jest hashowany SHA-256 „w locie” (Transform na stdout) i porównywany z manifestem.
- Przy dekodowaniu `-B` ≥ wartości użytej przy budowie (zapisanej w manifeście, min. 64 MB) – wymóg xdelta.
- Binarka jest szukana: `XDELTA3_PATH` → `resources/bin/` → `<projekt>/bin/` → `cwd/bin/` → PATH.

---

## 5. Dopasowywanie plików po strukturze (`core/match.cjs`, odpowiednik w `lite/XdpLite.cs` → `Engine.Plan`)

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
(zostaje tylko identyczna ścieżka). Foldery `.xdp-work-*`, `.xdp-ascii`, `_xdp_backup` oraz `Thumbs.db`, `desktop.ini`, `.DS_Store`
są domyślnie ignorowane.

- **Budowa:** A = plik zmodyfikowany, drzewo = oryginał. W patchu zapisywana jest ścieżka **oryginału** (`storePath`).
- **Stosowanie:** A = ścieżka z patcha, drzewo = folder główny wskazany przez użytkownika. Plik wynikowy trafia pod ścieżkę
  **znalezioną w folderze głównym** (`outRel`) – dzięki temu struktura odpowiada folderowi użytkownika.
  Dopasowywane są wpisy `delta` **oraz** wpisy `add` z flagą `identical` (pliki bez zmian).

---

## 6. Format pliku `.xdp`

Zwykły **ZIP bez kompresji danych** (xdelta już kompresuje; ZIP64 automatycznie > 4 GB; można go otworzyć 7-Zipem):

```
manifest.json
d/000001.xdelta    ← delta VCDIFF dla pliku zmodyfikowanego
a/000002.bin       ← pełna kopia pliku: nowego albo (identical:true) bez zmian względem oryginału
```

`manifest.json`:
```jsonc
{
  "format": "xdelta-folder-patch", "version": 3,            // 1 = bez nowych funkcji, 2 = rootFolder i/lub identical, 3 = outPath
  "name": "…", "description": "…", "createdAt": "ISO", "createdWith": "XDelta Folder Patcher x.y.z", "xdelta": "3.3.0",
  "rootFolder": "NazwaFolderu",                              // (v2, opcjonalne) nazwa wskazanego folderu ze zmodyfikowanymi plikami
  "options": { "level": 6, "secondary": "default", "checksum": true, "srcWindowMB": 64 },
  "files": [
    { "id": 1, "path": "data/maps/level1.bin",                 // ścieżka ORYGINAŁU – tylko do znalezienia źródła
      "outPath": "romfs/data/maps/level1.bin",                  // (v3) ścieżka w folderze ZMODYFIKOWANYM – tu trafia wynik
      "type": "delta", "entry": "d/000001.xdelta",
      "sourceSize": 0, "sourceSha256": "…", "targetSize": 0, "targetSha256": "…", "patchSize": 0 },
    { "id": 2, "path": "data/new.dat", "type": "add", "entry": "a/000002.bin",
      "targetSize": 0, "targetSha256": "…", "patchSize": 0 },
    { "id": 3, "path": "data/same.bin", "type": "add", "identical": true, "entry": "a/000003.bin",   // (v2) plik bez zmian
      "sourceSha256": "…", "targetSize": 0, "targetSha256": "…", "patchSize": 0 }
  ]
}
```
Zasady kompatybilności: nowszy `version` niż obsługiwany (`VERSION = 3` w `patchfile.cjs`) → czytelny błąd. `outPath` jest opcjonalne
(brak = zachowanie jak w v1/v2: wynik pod ścieżką znalezioną w folderze głównym); starsze wersje programu odrzucą patch v3 (sprawdzają `version`).
Przy `keepLayout:false` i bez nowych funkcji patch nadal jest zapisywany jako **v1**, z `rootFolder`/`identical` jako **v2**. Ścieżki z manifestu są walidowane
(`util.safeJoin`: brak `..`, dysków, ścieżek absolutnych); `rootFolder` musi być jednym bezpiecznym segmentem.
Zmiana formatu = podniesienie `VERSION` w `patchfile.cjs` + zmiana w `lite/XdpLite.cs` (`ReadManifest`) + opis tutaj.


### 6a. Samodzielny patcher `.exe` (od 1.4.0)
```
[ bajty XDelta-Patcher-Lite.exe ][ bajty patcha .xdp ][ int64 LE: długość .xdp ][ 8 bajtów ASCII: "XDPEXE01" ]
```
- Format patcha `.xdp` **się nie zmienia** (nadal v1/v2/v3) – `.exe` jest tylko opakowaniem. Stopka ma 16 bajtów; `stubLen = rozmiar − 16 − długość`.
- Zapis: `core/exe.cjs → makeExe` (Node) albo `Engine.MakeSelfExtractor` (Lite – kopiuje **samego siebie** bez ewentualnego wcześniejszego patcha); plik powstaje jako `*.tmp` i jest przemianowany.
- Odczyt: Lite przy starcie woła `Engine.ReadFooter(Application.ExecutablePath)`; jeśli jest znacznik – `Engine.ExtractPayload` do `%TEMP%\XDeltaPatcherLite-embedded\embedded-<pid>.xdp`
  (usuwany po zamknięciu) i okno pracuje w trybie „wbudowanym” (pole patcha zablokowane, tytuł z nazwą patcha, brak przycisku „Zapisz jako .exe…”).
- Wzorzec (stub) = `XdpLite.exe`; szukany kolejno: `XDP_LITE_STUB` → `resources/bin/XdpLite.exe` → `<projekt>/bin/XdpLite.exe` → `cwd/bin/` → `release/XDelta-Patcher-Lite-*.exe`.
  `build-lite.ps1` kopiuje zbudowaną Lite do `bin\XdpLite.exe`; `build.bat full|all` buduje Lite przed pakowaniem Electrona.
- **Zmiana układu stopki = zmiana w `exe.cjs` i w `XdpLite.cs` (Engine.ReadFooter / MakeSelfExtractor) oraz test `--selfcheck`.** Programy bez podpisu cyfrowego mogą być oznaczane przez SmartScreen/antywirusy.

---

## 7. Przepływy

### Buduj patch (`core/build.cjs`)
0. **Tryb pary plików** (oba wejścia to pliki): pomijane skanowanie i dopasowanie – jeden wiersz `rel = nazwa pliku zmodyfikowanego`, `storePath = nazwa oryginału`;
   `outPath` (v3) = `rel`, `rootFolder` nie jest zapisywany. Dalej jak niżej (hash, delta albo „bez zmian”).
1. Skan obu folderów (z filtrem ignorowanych wzorców).
2. `matchAll` → wiersze (`exact/suffix/ambiguous/new`). **Podgląd (`analyzeForUi`) dodatkowo wykrywa pliki bez zmian**
   (`markIdentical`: SHA-256 liczone tylko dla par o równym rozmiarze) → flaga `identical` + `identicalCount`.
   UI pokazuje podgląd; użytkownik może odznaczyć pliki.
3. Dla każdego pliku: `new` (albo oryginał o rozmiarze 0) → typ `add`; w przeciwnym razie SHA-256 oryginału i zmodyfikowanego –
   jeśli równe → **„bez zmian”**: z opcją `includeIdentical` trafia do patcha jako `add` + `identical:true`, bez niej jest pomijany
   (w obu przypadkach wchodzi do listy wyników ze statusem `identical` i flagą `included`); inaczej `xdelta encode` do katalogu
   roboczego `.xdp-work-*` obok pliku wyjściowego.
4. Jakikolwiek błąd pliku → **patch nie jest zapisywany** (brak cichych, niepełnych patchy).
5. Opcja `keepLayout` (domyślnie **włączona**) → w każdym wpisie `outPath = <ścieżka względna w folderze zmodyfikowanym>` (manifest v3).
   Opcja `includeRootFolder` → `manifest.rootFolder = nazwa folderu zmodyfikowanego`. Zapis ZIP (`patchfile.writePatch`) do `*.tmp`
   i zmiana nazwy na docelową. Katalog roboczy jest usuwany.
6. Opcja `makeExe` → po zapisie `.xdp` powstaje `<nazwa>.exe` (`exe.makeExe`); błąd (np. brak `XdpLite.exe`) tylko ostrzega (`exeError`).
7. Wynik: `{ ok, outFile, patchSize, counts{delta,added,identical,identicalIncluded}, rootFolder, keepLayout, pair, exeFile?, exeError?, files[], durationMs }`.
   UI pokazuje listę plików „bez zmian” (z oznaczeniem w patchu / pominięty) i przycisk „Zbuduj ponownie z plikami bez zmian”.

### Zastosuj patch (`core/apply.cjs`, Lite: `Engine.Apply`)
1. Odczyt manifestu, skan folderu głównego, dopasowanie wpisów `delta` i `add+identical`; zwykłe wpisy `add` mapowane przesunięciem prefiksu.
2. Tryb „nowy folder” + `rootFolder` w patchu + `useRootFolder` ≠ false → baza zapisu to `<wyjście>/<rootFolder>`.
3. Dla `delta`: SHA-256 źródła → (= `targetSha256` ⇒ „już załatany”; ≠ `sourceSha256` ⇒ „zła wersja”, pominięty, chyba że
   włączono „Ignoruj niezgodność”) → `xdelta decode` (delta czytana strumieniem z ZIP) do pliku tymczasowego → weryfikacja SHA-256 wyniku.
   Dla `add+identical` z odpowiednikiem w folderze głównym: równy SHA ⇒ „już załatany” (w trybie folder – kopia do wyniku, więc wynik jest kompletny),
   różny ⇒ plik jest odtwarzany z patcha. Bez odpowiednika ⇒ zapis jak nowy plik.
4. Ścieżka zapisu (`finalRel`): tryb **folder** + `useLayout` ≠ false + wpis ma `outPath` → **`outPath`** (struktura folderu zmodyfikowanego,
   np. `romfs/…`, `exefs/…`); w pozostałych przypadkach `outRel` (ścieżka znaleziona w folderze głównym; dla nowych plików – przesunięcie prefiksu).
   Tryb **inplace** zawsze używa `outRel`, bo nadpisuje oryginały tam, gdzie leżą.
   Zapis: tryb **folder** – `<baza>/<finalRel>`; tryb **inplace** – oryginał do `<root>/_xdp_backup/<RRRRMMDD-GGMMSS>/<outRel>`
   (jeśli kopia włączona; ścieżka = `finalRel`), potem nowy plik na miejsce (przy błędzie następuje przywrócenie).
5. Raport: załatane / nowe / już załatane / brak źródła / zła wersja / błędy.

---

## 8. Wersja Lite (`lite/XdpLite.cs`)

- Jeden plik, **C# 5** (kompilator `csc.exe` z .NET Framework 4.x: bez `$""`, `?.`, `nameof`, `out var`, wyrażeń `=>` w członkach).
  Referencje: System.Windows.Forms, System.Drawing, System.Web.Extensions (`JavaScriptSerializer` do manifestu), System.IO.Compression(.FileSystem).
- `Engine` = port logiki stosowania: odczyt `.xdp` (`ZipFile`), manifest v1/v2/v3 (`outPath` → `PatchEntry.OutPath`, `PlanRow.FinalRel`), skan folderu, dopasowanie po strukturze z głosowaniem,
  SHA-256, `xdelta3.exe -d -c -f -a -B … -s <źródło>` ze strumieniami stdin/stdout, tryby folder/w miejscu, backup, `rootFolder`, `identical`,
  anulowanie. Zmienna `XDP_XDELTA3` nadpisuje ścieżkę xdelta (testy/diagnostyka). Folder wyjściowy leżący **wewnątrz** folderu głównego nie jest skanowany
  (`skipDir`), więc ponowne uruchomienie nie widzi wyników poprzedniego. `CreateHardLink` (kernel32) jest w `try/catch` – przy braku API następuje zwykła kopia.
- **Motyw jasny/ciemny (1.4.0):** `Theme` (paleta: `Bg, Panel, PanelOff, Fg, Muted, Border, Accent, Disabled, OffFill, PrimaryOff*, Error, Track`), przycisk „Motyw: ciemny/jasny” (prawy górny róg),
  zapis w `settings.ini` (`theme=dark|light`; bez wpisu – ustawienie Windows `AppsUseLightTheme`), pasek tytułu przez `DwmSetWindowAttribute` (atrybut 20, zapas 19), ciemne paski przewijania dziennika (`SetWindowTheme`).
  **Przyczyna „znikających napisów” w ciemnym motywie:** systemowe `CheckBox`/`RadioButton`/`Button`/`TextBox` w stanie `Enabled=false` rysują tekst kolorem `GrayText` niezależnie od `ForeColor`.
  Dlatego kontrolki są rysowane samodzielnie (`ThemedButton`, `ThemedCheck`, `ThemedRadio`, wspólne `TogglePaint`), a pola tekstowe „wyłączamy” przez `ReadOnly` + kolory motywu (`SetBox`). **Nowych kontrolek nie dodawać jako systemowych – używać klas `Themed*`.**
- **Samodzielny `.exe` (1.4.0):** przycisk „Zapisz jako .exe…” (`Engine.MakeSelfExtractor`), tryb „wbudowany” przy starcie (`Program.Main` → `Engine.ReadFooter/ExtractPayload`), pole patcha akceptuje też `.exe` z patchem. Patrz §6a.
- `xdelta3 -d` dostaje `-a` tylko gdy `-V` zgłasza wersję ≥ 3.3 (`Engine.SupportsNoArmor`, wynik w pamięci podręcznej; brak odpowiedzi = zakładamy wbudowane 3.3.0).
- UI: plik patcha → folder główny → tryb zapisu + folder wyjściowy → checkboxy (folder główny z patcha, **struktura folderu z patcha**, kopia zapasowa,
  ignoruj niezgodność) → „Zastosuj patch”, „Anuluj”, **„Wyczyść wszystko”**, pasek postępu, log. Drag & drop: `.xdp` = patch, pierwszy folder = folder główny, drugi = wyjście.
  Folder wyjściowy jest podpowiadany automatycznie (`<folder główny>_patched`, `SuggestOut`). Wywołania z wątku roboczego do UI idą przez `UiPost`
  (bezpieczne po zamknięciu okna). Tytuł okna zawiera wersję. Argument wiersza poleceń: ścieżka `.xdp` (np. „Otwórz za pomocą” / upuszczenie pliku na EXE). Ostatnie ścieżki: `%APPDATA%\XDeltaPatcherLite\settings.ini`.
- **Dwa warianty z jednego pliku:** Lite (domyślnie) – stosuje i buduje (`BuildForm`, `Engine.Build*`, w `#if !APPLY_ONLY`); **Mini** (`/define:APPLY_ONLY`) – tylko stosuje.
  Podgląd dopasowania ma tylko pełna wersja.
- **Napisy w Mini (1.7.0):** same krótkie etykiety, bez opisów: brak podtytułu pod nazwą programu, „1. Plik patcha (.xdp)”, „3. Gdzie zapisać”, „Nowy folder” / „W miejscu”,
  „Odtwórz strukturę folderu z patcha”, „Kopia zapasowa”, „Ignoruj niezgodność wersji”, jednowierszowa informacja o patchu (nazwa · liczba plików · rozmiar wyniku),
  kroki 2: „Folder główny (oryginał)” / „Folder docelowy” / „Folder główny (opcjonalnie)”. W Lite zostają dłuższe opisy, ale **bez** podpowiedzi „(np. romfs, exefs)”
  (także w oknie „Buduj patch”) i z nagłówkiem „3. Gdzie zapisać”. Napisy specyficzne dla wariantu są w `#if APPLY_ONLY … #else … #endif` w `MainForm`.
- **Okno wyboru folderu (1.7.0): `FolderPicker.Pick(owner, tytuł, ścieżka)`** – COM `IFileOpenDialog` + `FOS_PICKFOLDERS|FOS_FORCEFILESYSTEM` (to samo okno co w Eksploratorze: pasek adresu,
  szybki dostęp, wyszukiwarka, „Nowy folder”). .NET Framework 4.x w `FolderBrowserDialog` pokazuje stare okno-drzewko „Przeglądanie w poszukiwaniu folderu”, więc jest tylko **zapasem**
  (gdy COM zawiedzie). Okno startuje w najbliższym istniejącym folderze z pola. **Nowych wyborów folderu nie robić przez `FolderBrowserDialog`.** Pliki: nadal `OpenFileDialog`/`SaveFileDialog`.
- **Ikona (1.7.0):** `lite/icon.ico` jest wstawiana do `.exe` (`/win32icon`) – ikona pliku w Eksploratorze i na pasku zadań; `AppIcon.Get()` (`Icon.ExtractAssociatedIcon` na własnym `.exe`) ustawia ją
  w oknie głównym i w „Buduj patch” (`Icon = AppIcon.Get()`), więc nie powiększa pliku drugim zasobem. Samodzielne patchery `.exe` (kopie Mini/Lite) dziedziczą ikonę.
- **Każda zmiana w §6/§7 (format, zasady stosowania) wymaga odpowiedniej zmiany w `lite/XdpLite.cs`.**

---

## 9. Konwencje dla osób (i agentów) zmieniających kod

- Logika patchowania **tylko** w `electron/core/*.cjs` (bez importów z `electron`), żeby dało się ją testować `selftest.cjs`.
- Nowy kanał IPC: dodaj w `main.cjs` (`handle(...)`), w białej liście `preload.cjs`, w `bridge.ts`, w `mock.ts` i w tabeli §4.
- Nowe pola wyników/analiz: zaktualizuj `src/lib/types.ts` oraz `mock.ts`.
- Nowe opcje budowania: `normOptions` w `build.cjs`, `BuildOptions` w `types.ts`, `DEFAULT_BUILD_OPTIONS`, UI (`BuildTab`), mock.
- Nie edytuj ręcznie `package.json` (zależności tylko przez `npm install`, wersja przez `npm version`) ani `vite.config.ts`.
- Nowe pliki w `electron/` używają rozszerzenia `.cjs`.
- Po zmianach: `npx tsc --noEmit`, `node scripts/selftest.cjs`, `npm run build`; po zmianach w `lite/XdpLite.cs` także `bash scripts/litetest/run.sh`.
- Teksty UI są po polsku.
- Pliki `.bat` zapisuj z końcami linii CRLF i bez polskich znaków w komunikatach (kodowanie konsoli).
- Wywołania xdelta ze strumieniami wymagają `-a` dla wersji ≥ 3.3.0 (patrz §4) – nie usuwać.
- Format stopki `.exe` (§6a) jest wspólny dla `exe.cjs` i `XdpLite.cs` – zmieniaj oba i test `--selfcheck`.
- Lite/Mini: napisy specyficzne dla wariantu w `#if APPLY_ONLY`; w Mini tylko krótkie etykiety (bez opisów i „np. …”). Wybór folderu tylko przez `FolderPicker.Pick`; ikona okna przez `AppIcon.Get()`.
- Lite: kolory tylko z `Theme.*`, nigdy `Color.FromArgb` na sztywno w kontrolkach (poza gradientem paska postępu).

## 10. Znane ograniczenia / pomysły na rozwój
- Brak obsługi usuwania plików (patch tylko dodaje/zmienia). Pomysły: wpis `type:"delete"` (format v4), skrypt/komenda po patchu, podpis patcha.
- Tryb pary plików: w trybie „w miejscu” wynik trafia pod nazwą **oryginału** (zasada §7.4) – zmiana nazwy działa w trybie „nowy folder”.
- Samodzielny `.exe` zawiera cały program Lite (~0,4–0,6 MB) + patch; nie jest podpisany.
- Brak wsparcia dla pojedynczych plików `.xdelta` z DeltaPatchera/xdelta CLI (można dodać tryb „klasyczny”).
- Tylko Windows x64 w paczce EXE (kod rdzenia działa też na Linux/macOS, jeśli dostępny jest `xdelta3` w PATH).
- xdelta 3.3.0 wymaga Windows 8+ (Windows 7 nie jest wspierany).
- Pliki bez zmian dołączone do patcha powiększają go o pełny rozmiar tych plików (nie są delta-kodowane – delta „identyczna” niczego by nie odtworzyła).
- Wersja Lite: brak podglądu dopasowania; ścieżki dłuższe niż 260 znaków mogą wymagać włączenia długich ścieżek w Windows.
- Patche zbudowane starszą wersją (< 1.2.0, format v1/v2) nie mają `outPath` – po zastosowaniu foldery typu `romfs/` nie są odtwarzane
  (UI pokazuje ostrzeżenie). Rozwiązanie: zbudować patch ponownie wersją ≥ 1.2.0.
- Aplikacje nie są podpisane cyfrowo (SmartScreen może ostrzegać).

## 11. Dziennik zmian
- **1.7.0** (Lite / Mini – ikony, napisy, normalne okna wyboru)
  - **Ikony w Lite i Mini:** dodano `lite/icon.ico` (16–256 px, z `build/icon.png`, przezroczyste rogi); `.exe` ma teraz ikonę (`/win32icon`), a okna – ikonę na pasku tytułu (`AppIcon`).
    `build-lite.ps1` ma `Ensure-Icon` (odtwarza plik, gdyby go zabrakło).
  - **Mini – same krótkie napisy** (patrz §8): bez podtytułu i opisów, „1. Plik patcha (.xdp)”, „3. Gdzie zapisać”, bez „(np. romfs, exefs)”.
  - **Lite:** „3. Gdzie zapisać”, usunięte „(np. romfs, exefs)” w opcji struktury (okno główne i „Buduj patch”).
  - **Normalne okno wyboru folderu** (`FolderPicker`, COM `IFileOpenDialog`) zamiast starego drzewka `FolderBrowserDialog` – we wszystkich przyciskach „Wybierz…”/„Folder…” (Lite, Mini, „Buduj patch”).
  - `selftest.cjs`: nowa sekcja „Lite / Mini: ikona, napisy, wybór folderu”. Wersja pakietu 1.7.0. Zachowano wszystkie pliki (`build.bat`, `build-lite.bat`, `run.bat`, skrypty, Electron, React) – bez przebudowy od zera.
  - Dokumentacja: ten plik uzupełniony o wersje 1.5.0–1.7.0 (wcześniej opisywał stan 1.4.0), trzy warianty programu, `build.bat`/`build-lite.bat` z Mini, audyt §15.
- **1.6.0** (odtworzone z kodu)
  - **Patch „tylko zmodyfikowane pliki” (bez oryginału):** każdy plik trafia do patcha w całości (`add`); manifest ma `standalone` / `requiresOriginal`; przy stosowaniu folder główny jest wtedy opcjonalny
    (pełna: `ApplyTab`, Lite: `Engine.NeedsOriginal/NeedsText`, etykieta kroku 2). Kod: `build.cjs` (tryb bez oryginału), `apply.cjs` (`describeNeeds`).
  - **Lite buduje patche:** okno „Buduj patch…” (`BuildForm`): foldery i pary plików, oba rodzaje patcha, folder główny, struktura, sumy dodatkowe, `.exe` – silnik `Engine.Build*` zgodny z rdzeniem Node (testy `litetest`).
  - **Wariant Lite Mini** (`APPLY_ONLY`, `XdpApply.exe` jako wzorzec patcherów), `build.bat`/`build-lite.bat` z wyborem wariantu.
- **1.5.0** (odtworzone z kodu)
  - **Sumy kontrolne:** `core/checksum.cjs` (CRC-32, MD5, SHA-1, SHA-256, SHA-512), zakładka „Sumy kontrolne”, format patcha **v4** (`sourceHashes`/`targetHashes`), „Sprawdź patch” (`patch:verify`, Lite: `Engine.VerifyPatch`),
    weryfikacja po zapisie.
  - Patch wbudowany w `.exe` czytany **bezpośrednio z pliku** (okno `[stubLen, stubLen+payloadLen)`) – bez wypakowywania do `%TEMP%`.
- **1.4.0**
  - **Lite: motyw jasny i ciemny** (przełącznik w oknie, zapamiętywany; domyślnie wg Windows) + **naprawa nieczytelnych napisów w ciemnym motywie** (wyłączone pola wyboru, przyciski, pola tekstowe) – własne rysowanie kontrolek.
  - **Samodzielny patcher `.exe`** (§6a): rdzeń `electron/core/exe.cjs`, `Engine.MakeSelfExtractor/ReadFooter/ExtractPayload` w Lite, IPC `patch:makeExe`, `exe:stub`, `dialog:saveExe`;
    opcja „Utwórz też samodzielny plik .exe” (Buduj), przycisk „Zapisz jako .exe…” (Zastosuj i Lite); pełna wersja otwiera też `.exe` z patchem (`resolvePatch`).
  - **Tryb „Para plików”** (Buduj): dwa pojedyncze pliki dowolnych typów/nazw (`1.txt` → `1.jpg`), IPC `dialog:file`, `PathPicker kind="file"`, flaga `renamed`, `pair` w wynikach.
  - `build.bat full|all` buduje Lite do `bin\XdpLite.exe` (wzorzec patcherów); `build-lite.ps1` kopiuje wynik do `bin\`; `electron-builder.yml` dołącza `XdpLite.exe` (opcjonalnie).
  - Lite: `-a` dla xdelta tylko ≥ 3.3.0 (`SupportsNoArmor`) – działa też z `XDP_XDELTA3` wskazującym starsze wersje (testy).
  - Testy: `selftest.cjs` (+ para plików, `.exe`), `litetest` (+ `--selfcheck`, zgodność stopki Node ↔ Lite); cały `XdpLite.cs` kompiluje się pod .NET 8 `LangVersion=5` bez ostrzeżeń.
  - Aplikacja webowa (Next.js) w piaskownicy: strona z opisem, FAQ, listą plików i pobraniem projektu (`/api/download`) – patrz §12.
- **1.3.0**
  - **Naprawa budowy Lite (`CS1566`):** `/resource` bez cudzysłowu wokół „plik,nazwa” (ścieżka względna) – patrz §3. Budowa Lite przeniesiona do `scripts\build-lite.ps1`.
  - **Naprawa `find: '/i': No such file or directory`** w `build.bat` (pełna ścieżka do `System32\find.exe`).
  - **Nowy `build-lite.bat`** – wersja minimalistyczna (tylko stosowanie patchy) budowana **bez Node.js/npm**; `build.bat lite` robi to samo.
  - Lite: poprawiony układ okna (pusty wiersz nad dziennikiem), `UiPost` (brak wyjątków po zamknięciu okna w trakcie pracy), automatyczna podpowiedź folderu
    wyjściowego, pominięcie folderu wyjściowego w skanie folderu głównego, `CreateHardLink` w `try/catch`, wersja w tytule okna.
  - Testy: `selftest.cjs` sprawdza skrypty `.bat/.ps1` (ASCII, CRLF, brak gołego `find`, poprawny `/resource`); nowy `scripts/litetest/` (silnik Lite pod .NET 8, C# 5).
- **1.2.0**
  - **Naprawa struktury (romfs/exefs):** nowy format patcha **v3** z `outPath` – wynik stosowania odtwarza strukturę folderu zmodyfikowanego
    (`romfs/…` + `exefs/…`), zamiast gubić prefiks odpowiadający „korzeniowi” oryginału (wcześniej powstawało `bin/…` + `exefs/…`).
    Opcje: „Zachowaj strukturę folderu zmodyfikowanego” (build, domyślnie wł.), „Odtwórz strukturę folderu z patcha” (apply); `useLayout` w `apply:run`,
    `keepLayout` w opcjach budowy; podgląd pokazuje „wynik: …” / „zapis: …”; Lite obsługuje v3 (`Engine.LayoutOf`, `FinalRel`).
  - **Folder wyjściowy / nazwa pliku (Buduj):** folder + osobne pole nazwy pliku + „Zapisz jako…” (standardowe okno zapisu). Opis patcha w osobnej karcie.
  - **„Wyczyść wszystko”** w obu zakładkach pełnej wersji i w Lite (`useJob.reset`).
  - **`build.bat`:** przepisany bez bloków `if ( … )` z nawiasami w tekście (przyczyna zamykania się okna przy budowie Lite); log kompilatora
    `lite\obj\csc.log` wypisywany przy błędzie; zawsze `pause`; ponowne uruchomienie w `cmd /k` po dwukliku; kontrola `bin\xdelta3.exe`, `dist\index.html`.
  - Lite: metoda `Finalize` przemianowana na `FinishFile` (unikanie kolizji z destruktorem C#).
  - `selftest.cjs`: scenariusz `romfs` + `exefs`, `useLayout:false`, `keepLayout:false`, tryb „w miejscu”; wersja pakietu 1.2.0.
- **1.1.0**
  - **xdelta 3.3.0** (`get-xdelta.cjs` pobiera `xdelta3-3.3.0-windows-x86_64.zip`; znacznik wersji `bin/xdelta3.version`);
    naprawa „armor requires a seekable target” (flaga `-a` dla ≥ 3.3.0).
  - **Pliki bez zmian:** wykrywanie w podglądzie (licznik, filtr, badge), lista po budowie, checkbox „Dołącz pliki bez zmian”,
    przycisk „Zbuduj ponownie z plikami bez zmian”; nowy typ wpisu `add + identical` (format v2).
  - **Folder główny w patchu:** checkbox „Dołącz wskazany folder główny” (`rootFolder`) + „Odtwórz folder główny z patcha” przy stosowaniu.
  - **Folder wyjściowy patcha** w zakładce „Buduj” (bez okna zapisu po kliknięciu „Buduj”).
  - **Wersja minimalistyczna (Lite)** – `lite/XdpLite.cs`, EXE < 1 MB, tylko stosowanie patchy.
  - `build.bat` z wyborem: pełna / minimalistyczna / obie.
  - Domyślnie ignorowany `_xdp_backup/`; nowy komponent `Checkbox`; rozszerzony `selftest.cjs`.
- **1.0.0** – pierwsza wersja: zakładki „Zastosuj patch” i „Buduj patch”, format `.xdp` v1, dopasowanie po strukturze,
  tryby zapisu (nowy folder / w miejscu z kopią), weryfikacja SHA-256, `build.bat`, `run.bat`, selftest.

## 12. Przegląd budowy (audyt przy wersji 1.2.0) i uzasadnienie zmian

Stan zastany (po przeglądzie całego projektu): rdzeń `electron/core/*` (czysty Node, testowalny), cienka warstwa Electrona (`main.cjs`, `preload.cjs`),
UI React (`src/`), wersja Lite w C# (`lite/XdpLite.cs`) i skrypty `.bat`. Zachowano całą dotychczasową architekturę i API – zmiany są **addytywne**.

| Problem zgłoszony | Przyczyna | Rozwiązanie |
|---|---|---|
| `build.bat lite` kończy się błędem i zamyka okno | w `:build_lite` komunikat `(.NET Framework 4.x … 10/11)` w bloku `if not exist (…)` – nawias zamykał blok, cmd przerywał skrypt bez `pause` | przepisanie na `goto`, log `csc`, zawsze `pause`, tryb `cmd /k` po dwukliku (§3) |
| „Program zjada folder `romfs`” (wynik: `bin/` + `exefs/`) | w patchu zapisywano tylko ścieżkę **oryginału** (`storePath`); prefiks `romfs/` (≈ korzeń oryginału) znikał | format v3: `outPath` = ścieżka z folderu zmodyfikowanego; stosowanie w trybie folder używa jej (§6, §7) |
| nie da się zmienić nazwy pliku patcha / niewygodny wybór folderu wyjściowego | nazwa była ukryta w „Informacjach o patchu”, a jedyny wybór to okno „wybierz folder” | karta „Folder wyjściowy i nazwa pliku”: folder + pole nazwy + „Zapisz jako…” |
| brak szybkiego czyszczenia | – | „Wyczyść wszystko” (Buduj, Zastosuj, Lite) |

Mapa odpowiedzialności po zmianach: `build.cjs` (zapis `outPath`) → `patchfile.cjs` (VERSION 3) → `apply.cjs` (`layoutOf`, `finalRel`) → `types.ts`/`bridge.ts`/`mock.ts`
→ `BuildTab.tsx`/`ApplyTab.tsx` → `lite/XdpLite.cs` (`LayoutOf`, `FinalRel`, `cbLayout`, `ClearAll`) → `scripts/selftest.cjs`.

## 13. Przegląd budowy (audyt przy wersji 1.3.0) – „Lite nie chce się zbudować”

Zakres przeglądu: cały projekt (`electron/core/*`, `main.cjs`/`preload.cjs`, `src/`, `lite/XdpLite.cs`, `build.bat`, `run.bat`, `scripts/*`). Nic nie budowano od nowa –
poprawki są punktowe, architektura i format `.xdp` (v1/v2/v3) bez zmian.

Wynik uruchomienia zgłoszony przez użytkownika (`build.bat` → 2) i diagnoza:

| Objaw | Przyczyna | Rozwiązanie (1.3.0) |
|---|---|---|
| `find: '/i': No such file or directory` na początku `build.bat` | `echo %cmdcmdline% \| find /i …` – w `PATH` jest Git/MSYS, więc `find` to narzędzie uniksowe; przez to wykrywanie dwukliku nie działało (okno nie było „podtrzymywane”) | `"%SystemRoot%\System32\find.exe"` |
| `error CS1566: Błąd podczas odczytu pliku zasobów „…\bin\xdelta3.exe,xdelta3.exe”` | `/resource:"bin\xdelta3.exe,xdelta3.exe"` – cudzysłów wokół całości; `csc` traktuje to jako jedną ścieżkę (nie dzieli po przecinku) | `/resource:bin\xdelta3.exe,xdelta3.exe` (ścieżka względna bez spacji); budowa w `scripts\build-lite.ps1` |
| Lite wymagało Node.js/npm tylko po to, by pobrać `xdelta3.exe` i odczytać wersję | `build.bat lite` wołał `npm install` i `get-xdelta.cjs` | `build-lite.bat` / `build.bat lite`: PowerShell pobiera xdelta3 i czyta `package.json` – **Node.js niepotrzebny** |

Znaleziska w `lite/XdpLite.cs` (kod kompilował się poprawnie – sprawdzone `LangVersion=5` – ale były usterki wykonania):
- **układ okna:** wiersz z dziennikiem miał indeks o 1 za duży (`RowCount = RowStyles.Count + 1`) → pusty wiersz z `Percent 100` nad dziennikiem; poprawione;
- **wątki:** `BeginInvoke` po zamknięciu okna rzucał wyjątek z wątku roboczego → `UiPost`;
- **folder wyjściowy w głównym:** drugie uruchomienie widziało wynik pierwszego jako kandydatów (status `ambiguous`) → `skipDir`;
- **`CreateHardLink`:** brak obsługi wyjątku przy niedostępnym API → `try/catch` + kopia;
- **UX:** brak podpowiedzi folderu wyjściowego, gdy najpierw wybrano folder główny → `SuggestOut`; wersja w tytule okna.

Zweryfikowane (środowisko Linux: xdelta3 3.3.0 zbudowany ze źródeł, .NET SDK 8, PowerShell 7):
- `node scripts/selftest.cjs` – wszystkie testy rdzenia + lint skryptów `.bat/.ps1`;
- `bash scripts/litetest/run.sh` – silnik Lite (C# 5) daje pliki identyczne bajt-w-bajt jak folder zmodyfikowany (nowy folder, w miejscu + backup, nazwy spoza ASCII);
- cały `XdpLite.cs` (z WinForms) kompiluje się bez błędów i ostrzeżeń (`net8.0-windows`, `LangVersion=5`);
- `scripts/build-lite.ps1` – parsowanie, pobranie i rozpakowanie `xdelta3.exe` z GitHuba, poprawne argumenty dla `csc.exe` (atrapa kompilatora);
- `npx tsc --noEmit` i `npm run build` (pełna wersja – interfejs).
**Nie zweryfikowano** (brak Windows w środowisku): faktyczne uruchomienie `csc.exe` .NET Framework i działanie okna WinForms – po zmianach należy zbudować `build-lite.bat` na Windows.

Mapa odpowiedzialności za budowę Lite: `build-lite.bat` / `build.bat` → `scripts/build-lite.ps1` → `csc.exe` (`lite/XdpLite.cs` + `lite/obj/AssemblyInfo.g.cs`, zasób `bin/xdelta3.exe`) → `release/XDelta-Patcher-Lite-<wersja>.exe`.

Pomysły na dalszy rozwój (nie zrobione): tryb CLI w Lite (`/root:`, `/out:`, `/run`), podpisanie EXE, obsługa pojedynczych plików `.xdelta` (klasyczny tryb DeltaPatchera).

## 14. Uwaga o środowisku z podglądem webowym
W piaskownicy (Next.js + PostgreSQL) cały program leży w podfolderze `xdelta-patcher/` (w tej wersji – 1.7.0 – korzeń piaskownicy = korzeń projektu, czyli folder `7/` z repozytorium `danerx77/xd`).
Korzeń piaskownicy to osobna, cienka aplikacja webowa: `src/app/page.tsx` (opis, nowości, FAQ, lista plików, `AGENTS.md`), `src/app/api/download/route.ts` (ZIP projektu bez `node_modules`,
`dist`, `release`, `lite/obj` i pobieranych `.exe`) oraz `src/lib/project.ts`. Folder `xdelta-patcher/` jest wyłączony z `tsconfig.json` i `eslint.config.mjs` aplikacji webowej.
Kod desktopowy sprawdzamy własnymi narzędziami: `cd xdelta-patcher && npx tsc --noEmit && node scripts/selftest.cjs && npm run build`.

## 15. Przegląd obecnej budowy (audyt przy wersji 1.7.0)

Zakres: cały folder `7/` repozytorium (`electron/core/*`, `main.cjs`/`preload.cjs`, `src/`, `lite/XdpLite.cs`, `build.bat`, `build-lite.bat`, `run.bat`, `scripts/*`, `electron-builder.yml`).
Zasada: **nic nie budowano od nowa** – zmiany są punktowe i addytywne, wszystkie pliki (w tym `.bat`) zostały zachowane.

| Obszar | Stan zastany | Decyzja / zmiana w 1.7.0 |
|---|---|---|
| Dokumentacja | `AGENTS.md` opisywał 1.4.0, a kod i `package.json` to 1.6.0 (Mini, sumy, patche bez oryginału, Lite buduje) | uzupełniona w całości (§1, §2, §3, §8, §11) |
| `build.bat` / `build-lite.bat` / `run.bat` | kompletne: `full\|lite\|mini\|all`, CRLF, ASCII, bez `find`, `goto` zamiast bloków `if (…)`; przechodzą lint w `selftest.cjs` | bez zmian |
| `scripts/build-lite.ps1` | poprawny; ikona wstawiana tylko jeśli istniał `lite\icon.ico` – **a pliku nie było w repozytorium** (stąd EXE Lite/Mini bez ikony na zrzutach) | dodano `lite/icon.ico` + `Ensure-Icon` (zapas) |
| Lite/Mini – okna | brak ikony na pasku tytułu; stary dialog wyboru folderu (`FolderBrowserDialog`); długie opisy w Mini; „(np. romfs, exefs)” | `AppIcon`, `FolderPicker`, napisy wg §8 |
| Silnik (`Engine`) i format `.xdp` | zgodny z rdzeniem Node (v1–v4, stopka `.exe`, sumy, brak oryginału) | bez zmian; `litetest` przechodzi w całości |
| Pełna wersja (Electron + React) | kompletna (3 zakładki, IPC, mock w przeglądarce) | bez zmian |
| `electron-builder.yml` | dołącza `xdelta3.exe`, `XdpApply.exe`, `XdpLite.exe` jako opcjonalne `extraResources`; ikona `build/icon.png` | bez zmian |

Zweryfikowane w środowisku Linux (xdelta3 zbudowany ze źródeł, .NET SDK 8): `node scripts/selftest.cjs` (cały rdzeń + lint skryptów + nowe kontrole Lite/Mini), `bash scripts/litetest/run.sh` (silnik Lite),
kompilacja całego `XdpLite.cs` z WinForms w obu wariantach (`net8.0-windows`, `LangVersion=5`) bez błędów i ostrzeżeń oraz `npm run build` (interfejs pełnej wersji).
**Nie zweryfikowano** (brak Windows): faktyczne uruchomienie `csc.exe`, wygląd ikony w Eksploratorze i działanie `IFileOpenDialog` – po zmianach zbuduj `build-lite.bat` (opcja 3/`both`) i sprawdź: ikona pliku,
ikona okna, przycisk „Wybierz…” (okno jak w Eksploratorze).

Pomysły na dalszy rozwój: tryb CLI w Lite (`/root:`, `/out:`, `/run`), podpisanie EXE, klasyczne pliki `.xdelta`, własna ikona dla plików `.xdp` (skojarzenie w rejestrze).
