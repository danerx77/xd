# AGENTS.md — XDelta Folder Patcher

> **ZASADA NR 1:** ten plik jest dokumentacją „żywą”. Każda zmiana w kodzie, strukturze plików, formacie patcha,
> kanałach IPC, opcjach lub skryptach `.bat` **musi** być od razu odzwierciedlona tutaj (sekcje poniżej + „Dziennik zmian”).
> Jeśli zmieniasz kod, a nie zmieniasz tego pliku — zadanie jest niedokończone.

Aktualna wersja: **1.18.0** · systemy: **Windows** (`.exe`, wszystkie wersje), **Linux** i **macOS** (pełna wersja z oknem, od 1.18.0), **Android** (tylko tryb konsolowy w Termux, od 1.18.0) · silniki delt: **xdelta 3.3.0** (domyślny) i **HDiffPatch 5.1.3** (hdiffz / hpatchz, od 1.12.0) · format patcha: **`.xdp` v1–v6** (v4 = sumy dodatkowe; v5 = opis oryginału `manifest.lock`; **v6 = delty HDiffPatch** `manifest.engine:"hdiffpatch"`; pola `standalone`/`requiresOriginal` bez zmiany wersji) · plik wykonawczy: stopka **`XDPEXE01`** (samodzielny patcher z wbudowanym patchem), **`XDPEXE03`** (tylko zgodność wsteczna – opis oryginału; `XDPEXE02` „klucz” został zastąpiony w 1.10.0 przez `manifest.lock`)

---

## 1. Cel programu

Nowoczesne GUI do **masowego tworzenia i stosowania patchy xdelta dla całych folderów**
(np. poprawki do gier, tłumaczenia, mody) – z zachowaniem struktury folderów i podfolderów.
Inspiracja: [DeltaPatcher](https://github.com/marco-calautti/DeltaPatcher) (GUI do xdelta, ale tylko pojedyncze pliki)
oraz silnik [xdelta](https://github.com/jmacd/xdelta) (VCDIFF / RFC 3284). Ten projekt rozszerza ideę na **wiele plików naraz**.

### Wersje programu (od 1.13.0: pięć programów z jednego kodu; od 1.14.1 `.xdp` i `.hdiff` obsługuje to samo okno, wybór w `build.bat` / `build-lite.bat` / `build-hdiff.bat`)

| Wersja | Technologia | Silnik(i) delt | Co potrafi | Rozmiar EXE |
|---|---|---|---|---|
| **Pełna – „XDelta Folder Patcher”** | Electron + React (`electron/`, `src/`) | **xdelta3 + HDiffPatch** (wybór w zakładce „Buduj” – karta „Silnik delt”) | buduje **i** stosuje patche, podgląd dopasowania, filtry, log, „Sumy kontrolne”, surowe `.hdiff` (budowa + karta w „Zastosuj”) | duży (portable, ok. 100 MB) |
| **Lite** | WinForms C# (`lite/XdpLite.cs`), wbudowane `xdelta3.exe` + `hdiffz.exe` + `hpatchz.exe` | **xdelta3 i HDiffPatch – wybór w oknie „Buduj patch”** (od 1.13.0) | stosuje **i buduje** patche (foldery, pary plików, „tylko zmodyfikowane pliki”, „oryginał inny”, poziom kompresji, format wyniku `.xdp` / `.xdp`+`.hdiff` / same `.hdiff`), **stosuje `.xdp` i `.hdiff` w jednym oknie** (1.14.1), samodzielne `.exe`, „Sprawdź patch”, motyw jasny/ciemny | ok. 2,5 MB |
| **Lite Mini** (`/define:APPLY_ONLY`) | ten sam `lite/XdpLite.cs`, wbudowane `xdelta3.exe` + `hpatchz.exe` | **oba silniki przy stosowaniu** (silnik czytany z patcha) | **tylko stosuje** patche `.xdp`/`.exe` **oraz surowe `.hdiff`** (plik, folder z plikami `.hdiff`, delta całych folderów) w **jednym oknie** (1.14.1 – bez osobnego okna), sprawdza integralność, zapisuje samodzielne `.exe`; interfejs z samymi krótkimi napisami | ok. 1 MB |
| **HDiff Folder Patcher** (wydanie `hdiff` pełnej wersji) | Electron + React, `xdpFlavor: hdiff` (`electron-builder-hdiff.yml`) | **tylko HDiffPatch** | jak pełna, ale bez xdelta3 (patch xdelta3 jest odrzucany czytelnym błędem) | duży |
| **HDiff Patcher Lite / Mini** (`/define:HDIFF`, `HDIFF;APPLY_ONLY`) | ten sam `lite/XdpLite.cs` | **tylko HDiffPatch** | jak Lite / Mini, ale bez xdelta3 | ok. 2 MB / 0,6 MB |

> **Dlaczego „wybór” w Lite?** Do 1.12.0 silnik Lite był wybierany *w czasie kompilacji* (osobny program HDiff). Od 1.13.0 zwykłe Lite zawiera oba silniki i pozwala wybrać silnik
> w oknie „Buduj patch” (rząd „Silnik delt”: xdelta3 / HDiffPatch; HDiffPatch aktywny tylko gdy w EXE jest `hdiffz.exe`), a Lite Mini stosuje patche obu silników bez żadnego wyboru
> (silnik jest zapisany w patchu). Osobne programy „HDiff …” zostają dla osób, które chcą wyłącznie HDiffPatch.

### Platformy (od 1.18.0)

| System | Co działa | Jak zbudować | Uwagi |
|---|---|---|---|
| **Windows 10/11 x64** | wszystkie wersje: pełna, Lite, Mini, HDiff pełna / Lite / Mini; samodzielne patchery `.exe` | `build.bat`, `build-lite.bat`, `build-hdiff.bat` (bez zmian) | jedyna platforma dla Lite/Mini (WinForms, `csc.exe`) i dla tworzenia samodzielnych `.exe` |
| **Linux x64 / arm64** | pełna (xdelta3 + HDiffPatch) i wydanie HDiff – Electron | `bash build.sh` (menu), `bash build-hdiff.sh`, `bash run.sh`; wynik: **AppImage**, **tar.gz**, opcjonalnie **deb** | binarki `xdelta3`, `hdiffz`, `hpatchz` (bez `.exe`) pobierają `get-xdelta.cjs` / `get-hdiffpatch.cjs` i pakuje `electron-builder-unix*.yml`; **zbudowane i sprawdzone** (AppImage + tar.gz) w środowisku Linux |
| **macOS Intel / Apple Silicon** | pełna i HDiff – Electron | `bash build.sh` **na macOS** (`XDP_ARCH=x64\|arm64`, `XDP_MAC_ADHOC=1`); wynik: **dmg**, **zip** | `.dmg` da się zbudować tylko na macOS (ograniczenie Apple); program niepodpisany; konfiguracja i pobieranie binarek sprawdzone, **samo pakowanie na macOS – niezweryfikowane** (brak sprzętu) |
| **Android** | **tylko tryb konsolowy** (`xdp`, Termux) – budowa, stosowanie, sprawdzanie, sumy, surowe `.hdiff` | `bash scripts/termux-setup.sh` | **Okno ani APK nie są możliwe z tego kodu** (Electron nie istnieje na Androidzie, Lite to WinForms) – patrz §20 (plan natywnej aplikacji) |

Lite / Mini **nie mają** odpowiednika dla Linuksa / macOS (WinForms) – tam używa się pełnej wersji (Electron) lub `xdp`. Patche `.xdp` / `.hdiff` są **w obie strony zgodne** między wszystkimi systemami i wersjami (format bez zmian).
Samodzielny patcher `.exe` zawsze jest programem **Windows** (wzorzec `XdpApply.exe` z `build-lite.bat`) – można go złożyć także w pełnej wersji na Linuksie / macOS, jeśli skopiuje się wzorzec do `bin/`.

Obie wersje Lite mają **ikonę** (`lite/icon.ico` → `/win32icon` w pliku `.exe` + ikona obu okien: `AppIcon`) i **normalne okno wyboru folderu** Windows (`FolderPicker`, §8).

Pełna wersja ma trzy zakładki (Zastosuj, Buduj, Sumy kontrolne); dwie główne:

| Zakładka | Wejście | Wynik |
|---|---|---|
| **Zastosuj patch** | plik `.xdp` + folder główny (oryginał) + miejsce zapisu | zmodyfikowane pliki w tej samej strukturze folderów |
| **Buduj patch** | folder ze zmodyfikowanymi plikami + folder główny oryginału + **folder wyjściowy** | jeden plik `.xdp` zapisany w folderze wyjściowym |

### Silniki delt: xdelta3 i HDiffPatch (1.12.0 → 1.13.0)

- **xdelta3** (domyślny) liczy delty VCDIFF strumieniami (stdin/stdout). **HDiffPatch** ([sisong/HDiffPatch](https://github.com/sisong/hdiffpatch)) liczy delty `hdiffz` na **plikach** i zwykle daje mniejsze
  patche dla dużych plików oraz szybciej je stosuje (`hpatchz`). Wybór silnika: pełna wersja – karta **„Silnik delt”** w zakładce „Buduj” (od 1.13.0 widoczna od razu, nie tylko w „Opcjach zaawansowanych”);
  Lite – rząd „Silnik delt” w oknie „Buduj patch”. Przy **stosowaniu** silnik rozpoznawany jest z patcha (`manifest.engine`), użytkownik niczego nie wybiera.
- **Jakie pliki tworzy HDiffPatch (a czym jest `.xdp`)** – HDiffPatch nie zna folderów ani formatu `.xdp`; jego własny wynik to **plik delty `.hdiff`** (nagłówek `HDIFF13`, `HDIFFSF20` albo `HDIFFW26`)
  dla **jednej pary plików**: `hdiffz stary nowy delta.hdiff` i `hpatchz stary delta.hdiff nowy`. Ten program pakuje takie delty do zwykłego kontenera `.xdp` jako `d/<id>.hdiff`
  (obok `manifest.json` z opisem folderów, sumami SHA-256 i opcjami), dzięki czemu foldery, struktura, „bez zmian”, „folder główny”, samodzielne `.exe` i weryfikacja działają **identycznie dla obu silników**.
  Patch bez delt (tryb „Bez oryginału”, „Oryginał inny”) nie zawiera plików HDiffPatch i nie wymaga `hpatchz`.
- **Surowe pliki `.hdiff` (1.13.0)** – opcja „Zapisz też surowe delty .hdiff” (`options.rawHdiff`, tylko silnik HDiffPatch, nie w trybach bez delt): obok `.xdp` powstaje **`<patch>.hdiff`** (para plików)
  albo folder **`<patch>-hdiff/<ścieżka>.hdiff`** (po jednej delcie na zmieniony plik). Takie pliki otwiera samo `hpatchz`; pełna wersja stosuje je też w karcie
  **„Surowa delta HDiffPatch (.hdiff) – bez patcha .xdp”** (zakładka „Zastosuj”, kanał `hdiff:applyRaw`: oryginał + `.hdiff` → wynik; odmawia nadpisania oryginału).
- **Skąd program bierze `hdiffz` / `hpatchz`** (`electron/core/hdiffpatch.cjs`): `HDIFFZ_PATH`/`HPATCHZ_PATH` → `HDIFFPATCH_DIR` → `resources/bin` (paczka) → `<projekt>/bin` → `cwd/bin` → **`<dane użytkownika>/bin`** → `PATH`.
  Gdy ich brak, program **pobiera je sam** (`install()`, wydanie 5.1.3, `github.com/sisong/HDiffPatch/releases`, `yauzl`) do `<userData>/bin` – automatycznie przy pierwszym uruchomieniu okna, przy pierwszej budowie/stosowaniu
  patcha HDiffPatch albo przyciskiem **„Pobierz HDiffPatch”**. Brak HDiffPatch **nie blokuje xdelta3** (w pełnej wersji to żółte ostrzeżenie, nie czerwony błąd). Skrypty `get-hdiffpatch.cjs` (Node) i `build-lite.ps1` (Lite) pobierają go do `bin\`.
  W Lite `hdiffz.exe`/`hpatchz.exe` są **zasobami osadzonymi w EXE** (`/resource:bin\hpatchz.exe,hpatchz.exe`), rozpakowywanymi do folderu roboczego obok wyniku (nic w `%TEMP%`).

### Kluczowe funkcje
> **Uwaga o aktualności opisów poniżej:** punkty o „kluczu `.exe`” (1.8.0) opisują stan historyczny. Od **1.10.0** 3. rodzaj patcha to **„Oryginał inny + zmodyfikowane pliki”**: powstaje **tylko `.xdp`**
> z pełnymi kopiami i opisem oryginału w `manifest.lock` (v5), bez `.exe`; stopka `XDPEXE03` jest tylko czytana dla zgodności wstecznej. Od **1.11.0** Lite ma poziom kompresji i kompresję wtórną (`-S`),
> od **1.12.0** drugi silnik (HDiffPatch) i wydanie „hdiff”, od **1.13.0** wybór silnika w Lite, surowe `.hdiff` i samopobieranie HDiffPatch (patrz sekcja o silnikach powyżej oraz §17).
- **Samodzielny patcher `.exe` (1.4.0)**: plik `.exe` = program Lite + dopisany patch `.xdp` + stopka (§6a). Tworzy go pełna wersja (opcja „Utwórz też samodzielny plik .exe”
  przy budowie, przycisk „Zapisz jako .exe…” w zakładce „Zastosuj”) oraz sama Lite („Zapisz jako .exe…”). Uruchomiony `.exe` wczytuje wbudowany patch – użytkownik
  wskazuje tylko folder główny i miejsce zapisu. Pełna i Lite potrafią też *otworzyć* taki `.exe` w polu „Plik patcha” (patch jest wypakowywany do `%TEMP%`).
- **Para plików (1.4.0)**: w zakładce „Buduj patch” tryb „Para plików” – dwa pojedyncze pliki dowolnego typu (np. `1.txt` → `1.jpg`); dopasowanie wprost, bez względu na nazwę
  i rozszerzenie. W patchu `path` = nazwa oryginału, `outPath` = nazwa wyniku, więc po zastosowaniu (tryb „nowy folder”) powstaje plik o nowej nazwie. xdelta działa na bajtach –
  przy zupełnie różnych typach delta ma rozmiar ≈ pliku docelowego, ale działa i jest weryfikowana SHA-256.
- **Motyw jasny/ciemny w Lite (1.4.0)**: patrz §8.
- **Trzy rodzaje patcha w zakładce „Buduj” (1.8.0)** – karta **„Rodzaj patcha”**:
  1. **Delta – oryginał + zmodyfikowane pliki** (zwykły `.xdp` z deltami xdelta, wymaga oryginału przy stosowaniu),
  2. **Bez oryginału – same zmodyfikowane pliki** (`.xdp` z pełnymi kopiami; tryb „Bez oryginału”, bez oryginału i przy budowie, i przy stosowaniu),
  3. **Klucz `.exe` – plik wykonawczy (klucz uruchomienia patcha)**: obok `.xdp` powstaje mały program-klucz,
     który **nie zawiera żadnych danych patcha** (0 bajtów plików do wyciągnięcia – tylko opis JSON z nazwą/rozmiarem/SHA-256 wskazanego `.xdp`),
     czyli jest „kluczem do uruchomienia patcha”. Szczegóły: **§6b**. Klucz i `.xdp` muszą leżeć w tym samym folderze;
     po uruchomieniu (dwuklik lub otwarcie w polu „Plik patcha”) program zachowuje się dokładnie jak przy zwykłym patchu
     (oryginał + zmodyfikowane pliki), bo po prostu stosuje ten sam plik `.xdp`.
- **Oryginał = folder LUB pojedynczy plik (1.9.0)** – przy stosowaniu **każdego z trzech rodzajów patcha** (zwykły `.xdp`, samodzielny `.exe` z patchem w środku,
  klucz `.exe`) pole „Oryginał” przyjmuje **folder** (skan podfolderów, dopasowanie po strukturze – jak dotąd) albo **jeden plik**. Pełna wersja: pole z przyciskami
  „Folder…” i „Plik…” (`PathPicker kind="any"`, drag & drop obu rodzajów); Lite/Mini: przyciski „Folder…” i „Plik…” (`bRoot`/`bRootFile`), upuszczenie pliku innego niż
  `.xdp`/`.exe` do pustego pola oryginału. Zasady dopasowania pliku do wpisu patcha – **§7 (Zastosuj patch, pkt 0)**. W trybie „w miejscu” plik jest nadpisywany
  (kopia w `_xdp_backup` **obok pliku**); w trybie „nowy folder” wynik trafia do folderu wyjściowego (ochrona przed nadpisaniem oryginału – §7).
  W zakładce „Buduj” tryb „Bez oryginału” przyjmuje folder **albo plik** (`kind="any"`); „Para plików” i „Foldery” – bez zmian.
- Przeciąganie folderów/plików (drag & drop) lub wybór dialogiem albo wklejenie ścieżki.
- **Automatyczne odnajdywanie oryginałów** po nazwie i strukturze folderów (patrz §5) – także gdy folder zmodyfikowany ma inny
  poziom zagnieżdżenia niż oryginał.
- Weryfikacja SHA-256 pliku źródłowego przed i wyniku po patchowaniu; wykrywanie „już załatane” i „zła wersja pliku”.
- Tryby zapisu: **nowy folder** (struktura zachowana) albo **w miejscu** (z kopią zapasową w `_xdp_backup/<data>`).
- **Kopia zapasowa zastępowanych plików (1.17.0) – w OBU trybach i we WSZYSTKICH wersjach (pełna, Lite, Mini, HDiff):** przełącznik jest zawsze dostępny (domyślnie włączony, w Lite/Mini zapamiętywany w `settings.ini`: `backup=1|0`).
  Istniejący plik, który zostałby nadpisany, jest **KOPIOWANY** (nie przenoszony – do chwili zapisu leży na swoim miejscu, a kopia jest sprawdzana rozmiarem) do `_xdp_backup/<RRRRMMDD-GGMMSS>/<ścieżka>`:
  tryb „w miejscu” → w folderze głównym (oryginały), tryb „nowy folder” → w **folderze wyjściowym** (stare pliki wyniku), surowe `.hdiff` (Lite/Mini) → obok pliku/folderu wyniku. Plik o identycznej zawartości (rozmiar + porównanie) nie jest kopiowany ponownie,
  więc kolejne uruchomienie do tego samego folderu nie mnoży kopii. Folder `_xdp_backup` jest pomijany przy skanowaniu oryginałów.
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
│                               (w repozytorium GitHub – `danerx77/xd` – ten projekt leży w osobnym folderze numerowanym (`15/`, `16/`, `17/`, …) **bezpośrednio w jego korzeniu: `build.bat`, `build-lite.bat`, `run.bat` itd. leżą obok `package.json`**. Wersja `17/` błędnie zagnieździła wszystko w `17/xdelta-patcher/` (obok szkieletu Next.js) i zgubiła `build/icon.png` oraz `lite/icon.ico` – naprawione w 1.14.1, patrz §18; w piaskownicy webowej korzeń projektu = korzeń piaskownicy, patrz §14)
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
│   └── litetest/             ← testy Lite pod .NET 8 (Linux/macOS/Windows): run.sh (silnik), compile.sh (1.9.0: kompilacja CAŁEGO XdpLite.cs w C# 5, Lite + Mini), gen.cjs (fixture z patchem z Node), Test.cs, Shim.cs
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

### 2a. Pliki dodane lub zmienione w 1.12.0–1.13.0 (uzupełnienie drzewa powyżej)

```
├── build-hdiff.bat           ← (1.13.0) = `build.bat hfull`: osobny program „HDiff Folder Patcher” (Electron, tylko HDiffPatch)
├── run-hdiff.bat             ← (1.13.0) uruchamia wydanie „hdiff” ze źródeł (`XDP_FLAVOR=hdiff`, pobiera HDiffPatch)
├── electron-builder-hdiff.yml← (1.13.0) pakowanie wydania „hdiff” (`extraMetadata.xdpFlavor: hdiff`, wzorce HdiffApply.exe/HdiffLite.exe, hdiffz+hpatchz)
├── bin/                      ← (poza gitem) xdelta3.exe, hdiffz.exe, hpatchz.exe (+ XdpApply.exe, XdpLite.exe, HdiffApply.exe, HdiffLite.exe – wzorce patcherów .exe)
├── scripts/
│   ├── get-hdiffpatch.cjs    ← (1.12.0) pobiera hdiffz/hpatchz (HDiffPatch 5.1.3, `--platform windows64|linux64|macos…`) do bin/
│   └── litetest/run.sh       ← (1.13.0) + sekcja „wybór silnika w Lite” (xdelta3/HDiffPatch + surowe .hdiff, Lite ↔ Node bajt-w-bajt)
├── electron/core/
│   ├── hdiffpatch.cjs        ← (1.12.0) wrapper hdiffz/hpatchz: opcje (`-c-zstd/lzma2/…`, `-SD/-WD`, `-m/-s`), `locate`, `info`, `encode`, `decode`;
│   │                           (1.13.0) `install()` (samopobieranie), `setUserDir`, `applyRaw()` (surowe .hdiff)
│   ├── flavor.cjs            ← (1.12.0) wydania `full` / `hdiff`: nazwa, dozwolone silniki, `normEngine`, `assertAllowed`
│   └── lock.cjs              ← (1.10.0) opis oryginału (3. rodzaj patcha „oryginał inny”) – `manifest.lock`
├── src/components/
│   ├── RawHdiffCard.tsx      ← (1.13.0) karta „Surowa delta HDiffPatch (.hdiff)” w zakładce „Zastosuj”
│   └── BuildOptionsPanel.tsx ← opcje xdelta3 / HDiffPatch (kompresja, format, tryb, wątki, weryfikacja przez hdiffz)
└── src/lib/engine.tsx        ← (1.12.0) kontekst wydania/silników (`useEngine`, `engineName`)
```

**Dodane w 1.14.0 / 1.14.1 (uzupełnienie):**

```
├── build/icon.png            ← ikona pełnej wersji (1024×1024); od 1.14.1 także ikona okna Electrona (`BrowserWindow.icon`) i plik w paczce (`files: build/icon.png` w obu `electron-builder*.yml`)
├── lite/icon.ico             ← ikona EXE i okien Lite/Mini (`/win32icon`) – MUSI być w repozytorium (bez niej build-lite.ps1 ostrzega „EXE bedzie bez ikony”)
├── electron/core/rawhdiff.cjs← (1.14.0) „czysty” HDiffPatch bez .xdp: `build` (wynik `hdiff`/`both`; układ `files` = <patch>-hdiff/<ścieżka>.hdiff, `dir` = jeden plik HDIFF19), `buildDir`, `applyFolder`, `inspectAny`
├── scripts/hdiff-raw-test.cjs← (1.14.0) test surowych .hdiff (9 grup: formaty sd/wd/std/vcd/bsd, HDIFF19, both, błędy) – `node scripts/hdiff-raw-test.cjs`
├── build-hdiff.bat, run-hdiff.bat, electron-builder-hdiff.yml  ← wydanie „hdiff” (bez zmian względem 1.13.0)
└── src/components/
    ├── SourceSwitch.tsx      ← (1.14.0) przełącznik w „Zastosuj”: „Patch .xdp / .exe” ↔ „Sam plik .hdiff”
    ├── OutputFormatCard.tsx  ← (1.14.0) karta „Format wyniku” w „Buduj” (sam .xdp / .xdp + .hdiff / same .hdiff)
    └── RawHdiffCard.tsx      ← (1.14.0) stosowanie surowych .hdiff w pełnej wersji (plik, folder delt, HDIFF19)
```

> **Układ plików (1.14.1):** wszystkie pliki projektu leżą w korzeniu (skrypty `.bat` – obok `package.json`). Nie zagnieżdżaj projektu w podfolderze i nie dokładaj do korzenia plików cudzych szkieletów (Next.js, drizzle itd.).

---

### 2b. Pliki dodane w 1.18.0 (Linux / macOS / Android; nic nie usunięto)

```
├── build.sh                  ← menu / `full | hfull | all | ui | dir | deb`: npm install → get-xdelta + get-hdiffpatch → `npm run build` → electron-builder (Linux: AppImage + tar.gz [+ deb]; macOS: dmg + zip); LF, ASCII, bash 3.2 (macOS)
├── build-hdiff.sh            ← = `build.sh hfull` (HDiff Folder Patcher)
├── run.sh / run-hdiff.sh     ← uruchomienie ze źródeł (odpowiedniki run.bat / run-hdiff.bat); root / brak DISPLAY → komunikaty, `XDP_NO_SANDBOX`
├── xdp, xdp.cmd              ← launcher trybu konsolowego (sh / Windows) → scripts/xdp-cli.cjs
├── electron-builder-unix.yml ← pakowanie Linux + macOS (pełna): extraResources `xdelta3`, `hdiffz`, `hpatchz` (BEZ .exe), cele AppImage/tar.gz/deb, dmg/zip, `executableName`, `desktopName`
├── electron-builder-unix-hdiff.yml ← to samo dla wydania hdiff (`extraMetadata.xdpFlavor: hdiff`, tylko hdiffz + hpatchz)
├── README.md                 ← krótka instrukcja dla wszystkich systemów (szczegóły – ten plik)
└── scripts/
    ├── dl-util.cjs           ← wspólne: `download`, `unzipFiles` (yauzl), `untarGzFiles` (zlib + własny czytnik tar – bez nowych zależności)
    ├── get-xdelta.cjs        ← (przepisany, Windows bez zmian) oficjalne binarki xdelta3 3.3.0: windows-x86_64/x86/arm64 (.zip), linux-x86_64/arm64, macos-x86_64/arm64 (.tar.gz); `--platform`, `XDP_ARCH`, `--system` (kopiuje xdelta3 z PATH – Termux/Alpine), awaryjnie system, gdy pobranie się nie uda
    ├── get-hdiffpatch.cjs    ← (zmiana) domyślna platforma = system hosta (`hostPlatform()`), nie na sztywno `windows64`
    ├── xdp-cli.cjs           ← tryb konsolowy: `doctor | info | build | apply | check | hash | raw` (rdzeń `electron/core`, bez Electrona)
    └── termux-setup.sh       ← Android: `pkg install nodejs xdelta3`, `npm install --omit=dev --ignore-scripts`, xdelta3 z systemu, HDiffPatch linux_arm64, `./xdp` do `$PREFIX/bin`
```
Zmienione istniejące pliki: `electron/main.cjs` (Linux: `no-sandbox` dla AppImage / `XDP_NO_SANDBOX`), `src/App.tsx` (baner podglądu wymienia `.bat` i `.sh`), `src/tabs/BuildTab.tsx` + `ApplyTab.tsx` (opisy: samodzielny `.exe` jest dla Windows), `scripts/selftest.cjs` (nowa sekcja 1.18.0), `VERSION` (1.18.0).
**Nie ruszano:** żadnego `.bat` / `.ps1`, `lite/XdpLite.cs`, `electron-builder.yml`, `electron-builder-hdiff.yml`, `electron/core/*`, formatu `.xdp`, ikon.

## 3. Budowanie i uruchamianie

### Wymagania
Windows 10/11 x64, [Node.js LTS](https://nodejs.org/) (≥ 18), dostęp do internetu przy pierwszym uruchomieniu
(npm + pobranie Electrona i xdelta3.exe). **Wersja Lite nie wymaga Node.js ani npm**: kompiluje ją `csc.exe`, który jest częścią Windowsa
(.NET Framework 4.x), a `xdelta3.exe` pobiera PowerShell (`scripts\build-lite.ps1`, wbudowany w Windows 10/11) – nic więcej nie trzeba instalować.
xdelta 3.3.0 wymaga Windows 8 lub nowszego.

### `build.bat` – budowa EXE (wybór wersji)
`build.bat` bez argumentu pokazuje menu; można też podać argument `full`, `lite`, `mini`, `hfull`, `hlite` albo `all`.

| Wybór | Kroki | Wynik w `release\\` |
|---|---|---|
| **1 / full** – pełna (xdelta3 + HDiffPatch) | `npm install` → `get-xdelta.cjs` + **`get-hdiffpatch.cjs`** (błąd pobrania HDiffPatch nie przerywa – program pobierze go sam) → `npm run build` (Vite → `dist/index.html`) → wzorzec Mini do `bin\\XdpApply.exe` (`-Variant stub`) → `electron-builder --config electron-builder.yml` | `XDelta-Folder-Patcher-<wersja>-portable.exe` |
| **2 / lite** | **bez Node.js:** `build-lite.ps1 -Variant lite` → `xdelta3.exe` + **HDiffPatch** → `csc.exe` (zasoby: `xdelta3.exe`, `hpatchz.exe`, `hdiffz.exe`) | `XDelta-Patcher-Lite-<wersja>.exe` (ok. 2,5 MB) |
| **3 / mini** | `-Variant mini` (`/define:APPLY_ONLY`; zasoby: `xdelta3.exe`, `hpatchz.exe`) | `XDelta-Patcher-Mini-<wersja>.exe` |
| **4 / hfull** – HDiff pełna | jak full, ale bez xdelta3: `get-hdiffpatch.cjs` (**wymagany**) → `npm run build` → `-Variant hstub` (`bin\\HdiffApply.exe`) → `electron-builder --config electron-builder-hdiff.yml` | `HDiff-Folder-Patcher-<wersja>-portable.exe` |
| **5 / hlite** – HDiff Lite + Mini | `-Variant hdiff` (`/define:HDIFF` oraz `HDIFF;APPLY_ONLY`; zasoby: `hdiffz.exe`, `hpatchz.exe`) | `HDiff-Patcher-Lite-<wersja>.exe`, `HDiff-Patcher-Mini-<wersja>.exe` |
| **6 / all** | wszystko po kolei (`-Variant all` + dwa przebiegi electron-builder) | wszystkie pliki |

`build-hdiff.bat` = `build.bat hfull`. `run.bat` / `run-hdiff.bat` uruchamiają pełną / „hdiff” ze źródeł (oba wołają `get-hdiffpatch.cjs`; `run-hdiff.bat` ustawia `XDP_FLAVOR=hdiff`).
`build-lite.bat [lite|mini|both|hlite|hmini|hdiff|all]` buduje same Lite (bez Node.js); `scripts\\build-lite.ps1 -Variant lite|mini|both|hlite|hmini|hdiff|all|stub|hstub`.

`xdelta3.exe`, **`hdiffz.exe` i `hpatchz.exe`** (oraz opcjonalnie wzorce `.exe`) są w wersji pełnej dołączane jako `extraResources` (`resources\bin\…`, filtr w `electron-builder.yml` – brak `XdpLite.exe` nie jest błędem) – poza archiwum asar;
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

### Linux i macOS – `build.sh` (od 1.18.0)
Wymagania: Node.js ≥ 18 (`apt install nodejs npm` / `brew install node`), internet przy pierwszym uruchomieniu (npm, Electron, binarki). `bash build.sh` bez argumentu pokazuje menu;
argumenty: `full` (xdelta3 + HDiffPatch), `hfull` (tylko HDiffPatch, = `build-hdiff.sh`), `all`, `ui` (tylko `dist/index.html`), `dir` (rozpakowany folder – szybki test pakowania), `deb` (+ pakiet .deb).

| Krok | Co robi |
|---|---|
| 0 | wykrycie systemu (Linux / Darwin; **Android/Termux → komunikat i wyjście**), architektury (`uname -m` → `x64`/`arm64`, nadpisanie `XDP_ARCH`), wersji z `VERSION` |
| 1/4 | `npm install` (gdy brak `node_modules/.bin/electron-builder`) |
| 2/4 | `node scripts/get-xdelta.cjs` (nie dla `hfull`) + `node scripts/get-hdiffpatch.cjs` (błąd HDiffPatch nie przerywa pełnej wersji – program pobiera go sam; w `hfull` jest wymagany) → `bin/xdelta3`, `bin/hdiffz`, `bin/hpatchz` |
| 3/4 | `npm run build` (Vite → `dist/index.html`) |
| 4/4 | `npx electron-builder --linux AppImage tar.gz --x64|--arm64 --config electron-builder-unix.yml -c.extraMetadata.version=<VERSION>` (macOS: `--mac dmg zip`; `XDP_MAC_ADHOC=1` → `-c.mac.identity=-`) |

Wyniki w `release/`: `XDelta-Folder-Patcher-<wersja>-linux-<arch>.AppImage` / `.tar.gz` / `.deb`, `…-mac-<arch>.dmg` / `.zip`; wydanie hdiff: `HDiff-Folder-Patcher-…`. Uruchomienie ze źródeł: `bash run.sh` / `bash run-hdiff.sh`.
**Zasady pisania skryptów `.sh`** (pilnuje `selftest.cjs`): koniec linii **LF** (CRLF psuje `#!/usr/bin/env bash`), tylko ASCII, bit wykonywalności (`chmod +x`; ZIP z `/api/download` ustawia go sam; po pobraniu z GitHuba można uruchamiać `bash build.sh`),
zgodność z **bash 3.2** (macOS): pusta tablica przy `set -u` tylko jako `${a[@]+"${a[@]}"}`, bez `mapfile`/tablic asocjacyjnych. Skrypty nie wołają niczego bez sprawdzenia `command -v`.
Linux: AppImage nie ma SUID-owego `chrome-sandbox` → `main.cjs` dodaje `--no-sandbox` przy `APPIMAGE` / `XDP_NO_SANDBOX=1` (okno nadal ma `contextIsolation` + `sandbox` renderera); `run.sh` ustawia to jako root.
macOS: `identity: null` (bez certyfikatu Apple) – program niepodpisany, pierwsze uruchomienie: prawy przycisk → Otwórz / `xattr -cr`; Apple Silicon bywa wymagający – wtedy `XDP_MAC_ADHOC=1`.

### Android – tryb konsolowy (Termux)
`bash scripts/termux-setup.sh` (Termux z F-Droid): pakiety `nodejs`, `xdelta3`; `npm install --omit=dev --ignore-scripts` (bez Electrona); `get-xdelta.cjs --system` (oficjalne binarki Linuksa są pod glibc, Termux używa bionic → bierzemy pakiet systemowy;
Node w Termux zgłasza `process.platform === 'android'`, więc `get-xdelta.cjs` sam przechodzi na system); HDiffPatch `linux_arm64` (binarki **statyczne**, zwykle działają; skrypt sprawdza `hpatchz -v`, a w razie niepowodzenia usuwa je i zostaje xdelta3).
Potem `xdp doctor | info | build | apply | check | hash | raw` (pliki telefonu: `termux-setup-storage` → `/sdcard/…`). **Nie zweryfikowano na prawdziwym telefonie** – rdzeń i CLI przetestowano na Linuksie (`selftest.cjs`).

### Tryb konsolowy `xdp` (`scripts/xdp-cli.cjs`, od 1.18.0)
| Polecenie | Opis | Rdzeń |
|---|---|---|
| `doctor [--json]` | stan xdelta3 / HDiffPatch, platforma | `xdelta.locate`, `hdiffpatch.info` |
| `info <patch>` | opis patcha `.xdp`/`.hdp`/`.exe` (silnik, liczba plików, rozmiar) | `apply.inspect` |
| `build <zmodyfikowane> <oryginał> -o <patch>` | `--engine xdelta3\|hdiffpatch`, `--level`, `--name`, `--description`, `--ignore`, `--standalone`, `--identical`, `--no-layout`, `--root-folder`, `--format xdp\|both\|hdiff` | `build.run` |
| `apply <patch> <oryginał> -o <folder>` | `--inplace`, `--no-backup`, `--force`, `--no-verify` | `apply.run` |
| `check <patch> <oryginał>` | zgodność oryginału (SHA-256), kod wyjścia ≠ 0 gdy niezgodny | `apply.verifyOriginal` |
| `hash <plik\|folder> --algo sha256,md5,crc32` | sumy kontrolne | `checksum.hashFile` |
| `raw <oryginał> <delta.hdiff\|folder-hdiff> -o <wynik>` | surowe delty HDiffPatch | `hdiffpatch.applyRaw`, `rawhdiff.applyFolder` |
Kody wyjścia: 0 OK, 1 błąd, 2 zły sposób użycia, 130 anulowano. `XDP_QUIET=1` wycisza komunikaty, `--json` (doctor/info/check/hash). CLI **nie ma własnej logiki** – tylko woła `electron/core` (zasada §9).

### Test rdzenia (bez GUI)
`node scripts/selftest.cjs` (wymaga xdelta3 w `bin/`, w PATH albo `XDELTA3_PATH=/ścieżka/do/xdelta3`).
Testuje: **tryb pary plików (`1.txt` → `1.jpg`, błąd przy pliku+folderze), samodzielny `.exe` (układ bajtów, `readFooter`, `extractPayload`, ponowne użycie `.exe` jako stuba)**, dopasowanie po przesuniętej strukturze, budowę, stosowanie (nowy folder / w miejscu), kopię zapasową,
wykrycie „już załatane” i „zła wersja”, **wykrywanie plików bez zmian, ich dołączanie do patcha, folder główny (v2), zgodność wsteczną (v1)**
oraz **strukturę folderu zmodyfikowanego (v3): scenariusz `romfs/` + `exefs/` przy oryginale będącym zawartością `romfs`** (wynik ma `romfs/…` i `exefs/…`,
nie ma `bin/` obok `exefs/`; tryb „w miejscu” ignoruje strukturę; `useLayout:false` i `keepLayout:false` zachowują stare działanie).
`XDP_FORCE_ASCII=1` symuluje ścieżki ASCII-safe z Windows.

> **1.9.0:** `selftest.cjs` ma sekcję „oryginał jako pojedynczy plik”: `analyze` (`rootIsFile`, dopasowanie wpisu, pozostałe delty = „brak źródła”), stosowanie pliku przez **`.xdp`, klucz `.exe` i samodzielny `.exe`**
> (bajt-w-bajt), plik o **innej nazwie** (dopasowanie po SHA-256), tryb **„w miejscu”** + kopia `_xdp_backup` obok pliku, **ochrona przed nadpisaniem oryginału**, obcy plik (brak dopasowania), **para plików**
> `1.txt → 1.jpg` na pliku o dowolnej nazwie i regresję „folder jako oryginał”; plus kontrole `XdpLite.cs` (naprawy CS0120/CS1503, `MatchSingleFile`, przycisk „Plik…”).
>
> **1.8.0:** `selftest.cjs` sprawdza też **3. rodzaj patcha** – sekcja „klucz uruchomienia patcha”: układ bajtów (stub + opis + stopka), znacznik `XDPEXE02`, brak danych patcha w kluczu (< 1 kB opisu), `resolveKey` (znalezienie `.xdp` obok + odrzucenie niezgodnego pliku po rozmiarze/SHA-256), `inspect`/`verifyPatch`/`patchHashes` przez klucz, stosowanie przez klucz (jak zwykły `.xdp`), `build.run(makeKey)` oraz odrzucenie klucza przez `makeExe` i `extractPayload`.

> **1.13.0 – nowe sekcje `selftest.cjs`:** surowe `.hdiff` (para plików i foldery: `<patch>.hdiff`, `<patch>-hdiff/…`), `hdiffpatch.applyRaw` (bajt-w-bajt + odmowa nadpisania oryginału),
> ignorowanie `rawHdiff` przy xdelta3, `install()` (pobranie HDiffPatch do wskazanego folderu – pomijane bez internetu) oraz kontrole skryptów: `build.bat`/`build-lite.bat`/`run.bat`/`build-hdiff.bat`/`run-hdiff.bat`
> (ASCII, CRLF, bez gołego `find`), `build-lite.ps1` (warianty, zasoby `hpatchz.exe`/`hdiffz.exe`, `/define:APPLY_ONLY;HDIFF`), obie konfiguracje `electron-builder*.yml`, wybór silnika w `XdpLite.cs`.
> HDiffPatch pod Linuksem do testów: `node scripts/get-hdiffpatch.cjs --platform linux64`; xdelta3 można zbudować ze źródeł (`gcc … xdelta3.c`, patrz §17).

> **1.14.1 – nowe testy:** `selftest.cjs` pilnuje, że okno Lite/Mini nie ma osobnego `RawHdiffForm` (`IsRawHdiffPath`, `StartApplyRaw`, `ApplyRawHdiffAuto`, `bPatchDir`, `rawMode`) oraz że Mini ma pole „1. Patch (.xdp lub .hdiff)”;
> `litetest/run.sh` ma sekcję „surowe .hdiff w głównym oknie” (tryb `Test.cs --raw-auto <oryginał|-> <delta|folder> <folder wyjściowy>`): folder z plikami `.hdiff`, pojedynczy plik, nazwa `*_patched` zamiast nadpisania oryginału, delta całych folderów (HDIFF19).
> Środowisko testowe bez Windows: `.NET 8 SDK` (`dotnet-install.sh --channel 8.0`), HDiffPatch `node scripts/get-hdiffpatch.cjs --platform linux64`, xdelta3 z `gcc` (`xdelta3.c`) – po testach usuń `bin/` (pliki Linuksa nie mogą trafić do projektu).

> **1.17.0 – nowe testy:** `selftest.cjs`: „nowy folder + kopia zapasowa” (nadpisany plik wyniku trafia do `<wyjście>/_xdp_backup/<data>/…`, identyczny nie, `backup:false` = brak) i kontrole `XdpLite.cs` (`DropHelper`, `cbBackup.Enabled = !busy`, `CopyToBackup`, `RawBackup`);
> `litetest/run.sh`: ta sama sytuacja w silniku Lite. Zachowanie okien WinForms (faktyczne upuszczanie myszą) można sprawdzić tylko na Windows – patrz §19.

### Test wersji Lite
> **1.12.0/1.13.0:** `compile.sh` kompiluje **cztery** warianty (LITE, MINI, HDIFF, HDIFF_MINI); `run.sh` ma sekcję „wybór silnika w Lite” (`Test.cs --build-engine`, zmienne `XDP_HDIFFZ` / `XDP_HPATCHZ` wskazują narzędzia Linuksa).
> **1.9.0 – `bash scripts/litetest/compile.sh`** kompiluje **cały** `lite/XdpLite.cs` (z WinForms) w obu wariantach (Lite i Mini `-p:DefineConstants=APPLY_ONLY`) jako `net8.0-windows`
> + `EnableWindowsTargeting` + `LangVersion=5` + `Shim.cs`. Skrypt odtwarza dokładnie te błędy, które zgłosił `csc.exe` użytkownika (`CS1502/CS1503` w `ReadKey`, `CS0120` w `MakeKey`),
> więc **każda zmiana w `XdpLite.cs` musi go przejść** (woła go też `run.sh`). `run.sh` ma sekcję „oryginał = pojedynczy PLIK” (`.xdp`, klucz `.exe`, samodzielny `.exe`, „w miejscu” + kopia, plik o innej nazwie).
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
| `patch:makeKey` | (1.8.0) **klucz uruchomienia patcha**: `{patchFile,outFile}` → `{outFile,size,stub,stubSize,keySize,descriptor}` – plik `.exe` **bez danych patcha** (tylko opis JSON wskazujący `.xdp` obok); źródłem musi być `.xdp`, nie `.exe` |
| `dialog:folder`, `dialog:openPatch`, `dialog:savePatch` | systemowe okna wyboru (`dialog:savePatch` = przycisk „Zapisz jako…” w zakładce „Buduj”: zwraca pełną ścieżkę, UI rozdziela ją na folder + nazwę) |
| `fs:stat` | sprawdzenie, czy upuszczona ścieżka to plik/folder |
| `shell:open`, `shell:show` | otwórz folder / pokaż plik w eksploratorze |
| `build:analyze`, `build:run` | analiza dopasowania (+ flaga `identical`) / budowa patcha |
| `apply:inspect`, `apply:analyze`, `apply:run` | informacje o patchu / analiza / stosowanie |
| `engine:info` | (1.12.0) stan silników: `{flavor, engines, defaultEngine, xdelta3?:{ok,version,path,error}, hdiffpatch?:{ok,version,diffPath,patchPath,installing,error}}` |
| `engine:install` | (1.13.0) pobiera HDiffPatch (hdiffz + hpatchz) do `<userData>/bin` i zwraca nowy stan silników |
| `hdiff:applyRaw`, `dialog:openHdiff`, `dialog:saveAny` | (1.13.0) surowa delta: `{oldFile, diffFile, output}` → `{output, bytes, sha256}` (hpatchz); okno wyboru `.hdiff`; „Zapisz wynik jako…” |
| `hdiff:applyFolder`, `hdiff:inspect` | (1.14.0) folder z plikami `.hdiff` + oryginał (folder/plik) → folder wynikowy; opis pliku `.hdiff` (`hpatchz -info`) albo folderu z deltami (`rawhdiff.inspectAny`) |
| `job:cancel` | anulowanie bieżącego zadania |
| zdarzenia `job:progress`, `job:log` | postęp `{stage,label,file,fileIndex,fileCount,fileFrac,overall}` i log `{level,message,time}` |

Żądania:
- `build:analyze` / `build:run`: `{ modifiedDir, originalDir, options, [outFile, name, description, excluded[]] }`;
  `options` = `{ engine, hdiff:{…}, rawHdiff, level, secondary, checksum, srcWindowMB, allowSuffix, includeIdentical, includeRootFolder, keepLayout, makeExe, makeLocked, lockMethod, standalone, ignore }` (od 1.10.0 `makeLocked` zastąpiło dawny `makeKey`; od 1.12.0 `engine` = `xdelta3`|`hdiffpatch`).
  Wynik budowy ma od 1.13.0 także `engine` i (gdy zażądano) `rawHdiff` – ścieżkę pliku/folderu surowych delt `.hdiff`.
  **Tryb pary plików:** gdy `modifiedDir` i `originalDir` są *plikami*, analiza zwraca `pair:true` i jeden wiersz (`status:'exact'`, `renamed` gdy nazwy się różnią); plik + folder = błąd.
  Wynik budowy zawiera `pair`, a przy `makeExe` także `exeFile` albo `exeError` (brak stuba nie unieważnia patcha `.xdp`).
  `outFile` składa UI z **folderu wyjściowego** + **nazwy pliku** (pole w kroku 3; puste = nazwa folderu ze zmianami).
- `apply:inspect/analyze/run` przyjmują też `patchFile` wskazujący **`.exe` z wbudowanym patchem** (`main.cjs → resolvePatch` wypakowuje go do `%TEMP%\xdp-embedded-<hash>.xdp`).
- `apply:run`: `{ patchFile, rootDir, mode:'folder'|'inplace', outDir, backup, force, useRootFolder, useLayout }`. **(1.9.0) `rootDir` może wskazywać FOLDER albo POJEDYNCZY PLIK** (`apply.resolveRoot`); `apply:analyze` i `apply:run` zwracają `rootIsFile`.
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


### 6c. Wersje v5 / v6 i pliki HDiffPatch (od 1.10.0 / 1.12.0)
- **v5 (1.10.0):** `manifest.lock` – opis oryginału (`kind:"xdp-original"`, `method: sha256|size`, `rootType`, `files[]`) zapisywany przez 3. rodzaj patcha „Oryginał inny + zmodyfikowane pliki” (pełne kopie + opis klucza; patrz `lock.cjs`).
- **v6 (1.12.0):** `manifest.engine: "hdiffpatch"` + `manifest.hdiffpatch: "5.1.3"`; wpisy delt: `"entry": "d/000001.hdiff"` (+ `entrySha256`); `options.hdiff` = `{ mode, matchScore, matchBlock, format, compress, level, threads, verify }`.
  Patche xdelta3 pozostają v4/v5 **bez** pola `engine` (brak pola = xdelta3). Patch „bez oryginału”/„oryginał inny” zbudowany w trybie HDiffPatch nie ma delt → zostaje v4/v5 i nie wymaga `hpatchz`.
  Starsze programy odrzucą v6 czytelnym błędem (sprawdzają `version`) zamiast zastosować go źle.
- Delta w `d/<id>.hdiff` to **dokładnie ten sam plik**, który tworzy `hdiffz` (można ją wypakować 7-Zipem z `.xdp` i zastosować ręcznie: `hpatchz stary delta.hdiff nowy`). Formaty delt: `HDIFFSF20` (`-SD`, domyślny), `HDIFFW26` (`-WD`), `HDIFF13`.
- Zmiana silnika/formatu = podniesienie `VERSION` w `patchfile.cjs` + `ReadManifest` w `XdpLite.cs` + ten opis.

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

### 6b. Klucz uruchomienia patcha – 3. rodzaj patcha (od 1.8.0)

Trzeci rodzaj pliku wynikowego z zakładki „Buduj” (karta **„Rodzaj patcha”**, obok „Delta – oryginał + zmodyfikowane pliki”
i „Bez oryginału – same zmodyfikowane pliki”). **Klucz to plik wykonawczy nie mający nic wspólnego z plikami zmodyfikowanymi:**
nie ma w nim żadnych danych patcha (0 bajtów do wyciągnięcia), tylko wskazanie pliku `.xdp`, który musi leżeć obok.

```
[ bajty XDelta-Patcher-Lite/Mini.exe ][ opis JSON ][ int64 LE: długość opisu ][ 8 bajtów ASCII: "XDPEXE02" ]
```

- **Opis (payload) to wyłącznie JSON** – kilkaset bajtów, bez żadnych plików z patcha:
  `{"kind":"xdp-key","keyVersion":1,"patch":"nazwa.xdp","patchSize":123,"patchSha256":"…","patchName":"nazwa","createdWith":"…","createdAt":"…"}`.
- **Stopka ma 16 bajtów** – identyczny układ jak w §6a, tylko inny znacznik: `XDPEXE01` = samodzielny patcher
  (patch w środku), `XDPEXE02` = **klucz** (patch osobno). Stąd `readFooter` zwraca teraz pole
  `kind: 'patch' | 'key'`; **zmiana znaczników = zmiana `electron/core/exe.cjs` ORAZ `lite/XdpLite.cs`
  (`FooterMagic` / `FooterMagicKey`, `ReadFooterCore`) oraz test `--selfcheck`.**
- **Tworzenie:** `electron/core/exe.cjs → makeKey({ patchFile, outFile, stub })` (Node) albo `Engine.MakeKey` (Lite);
  przy budowie – opcja `makeKey` w `BuildOptions` → wynik `keyFile` = `<nazwa>-klucz.exe` obok `<nazwa>.xdp`
  (w Lite: checkbox **„Utwórz klucz .exe (bez danych patcha)”**). Klucz powstaje z tego samego stuba co samodzielny
  patcher (`bin/XdpApply.exe` / `XdpLite.exe`), więc program w środku jest „na czysto” – bez wcześniejszego patcha.
- **Odczyt:** `exe.readKey(file)` → opis; `exe.resolveKey(file)` → ścieżka `.xdp` **leżącego obok klucza**
  (dokładnie po nazwie z opisu; zapas: jedyny `*.xdp` w folderze) + weryfikacja **rozmiaru i SHA-256** –
  niezgodny plik jest odrzucony czytelnym błędem, brak pliku → „Klucz nie odnalazł pliku patcha …”.
  `patchfile.openPatch` dla `.exe` ze znacznikiem `XDPEXE02` otwiera wskazany `.xdp` i zwraca go z polem
  `key: { exe, patch, name, fallback }` (a `embedded` zostaje `false`).
- **Stosowanie zachowuje się jak zwykły patch** (oryginał + zmodyfikowane pliki): `apply.inspect/verifyPatch/run`
  przyjmują ścieżkę klucza tak samo jak `.xdp`; `patchHashes` dla klucza zwraca `key.patchSha256` z opisu
  i **nie** liczy `payloadHashes` (nie ma czego hashować jako patcha). `extractPayload` na kluczu zgłasza
  „nie zawiera danych patcha”, a `makeExe` nie przyjmuje klucza jako źródła.
- **Lite / Mini:** `Program.Main` widzi stopkę `XDPEXE02` → tryb „wbudowany” (`keyMode`), `OpenPatchZip`
  wywołuje `ResolveKeyPatch` i otwiera `.xdp` obok – **nic nie trafia do `%TEMP%`**; w polu patcha widać
  „(klucz – plik .xdp leży obok programu)”. Przycisk „Wypakuj .xdp…” nie jest dostępny (nie ma czego wypakować).
- **Rozsyłanie odbiorcy:** dwa pliki – `nazwa.xdp` + `nazwa-klucz.exe` (oboje w tym samym folderze).
  Klucz jest tylko „kluczem do uruchomienia”, więc nie zastępuje patcha – bez `.xdp` nie działa.
- Testy: `node scripts/selftest.cjs` (sekcja „klucz uruchomienia patcha”) – układ bajtów, znacznik,
  brak danych w kluczu, `resolveKey` (znalezienie + odrzucenie niezgodnego pliku), stosowanie przez klucz,
  `build.run(makeKey)`, odrzucenie klucza jako źródła `makeExe`.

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
0. **(1.9.0) Oryginał = folder albo plik.** `resolveRoot` (Lite: `Directory.Exists`/`File.Exists` w `Engine.Apply`) rozpoznaje rodzaj ścieżki. Dla **pliku**: folder główny = folder pliku
   (to on jest bazą trybu „w miejscu” i kopii `_xdp_backup`), a zamiast skanowania i `matchAll` działa `matchSingleFile` (Lite: `Engine.MatchSingleFile`) – wpis patcha (delta lub „bez zmian”) wybierany jest
   kolejno: **(a) po nazwie pliku** (bez wielkości liter; przy kilku wpisach o tej nazwie rozstrzyga SHA-256 źródła/wyniku), **(b) po sumie SHA-256** (plik mógł zostać przemianowany),
   **(c) jedyny wpis patcha** wymagający źródła (np. para plików `1.txt → 1.jpg` – nazwa pliku nie ma znaczenia). Pozostałe delty dostają status „brak źródła” (pomijane), wpisy `add`
   i „bez zmian” bez pliku są zapisywane z patcha jak zawsze. **Ochrona:** w trybie „nowy folder” wynik, który trafiłby dokładnie na wskazany plik (folder wyjściowy = folder pliku
   i ta sama nazwa), kończy się błędem pliku (oryginał nietknięty); kopiowanie „już załatanych” pomija ten sam plik (`copyUnlessSame` / `CopyUnlessSame`). Kontrola „folder wyjściowy = folder główny”
   dotyczy tylko oryginału-folderu. Działa tak samo dla `.xdp`, samodzielnego `.exe` i klucza `.exe` (wszystkie otwierają ten sam patch).
1. Odczyt manifestu, skan folderu głównego (dla pliku – pkt 0), dopasowanie wpisów `delta` i `add+identical`; zwykłe wpisy `add` mapowane przesunięciem prefiksu.
2. Tryb „nowy folder” + `rootFolder` w patchu + `useRootFolder` ≠ false → baza zapisu to `<wyjście>/<rootFolder>`.
3. Dla `delta`: SHA-256 źródła → (= `targetSha256` ⇒ „już załatany”; ≠ `sourceSha256` ⇒ „zła wersja”, pominięty, chyba że
   włączono „Ignoruj niezgodność”) → `xdelta decode` (delta czytana strumieniem z ZIP) do pliku tymczasowego → weryfikacja SHA-256 wyniku.
   Dla `add+identical` z odpowiednikiem w folderze głównym: równy SHA ⇒ „już załatany” (w trybie folder – kopia do wyniku, więc wynik jest kompletny),
   różny ⇒ plik jest odtwarzany z patcha. Bez odpowiednika ⇒ zapis jak nowy plik.
4. Ścieżka zapisu (`finalRel`): tryb **folder** + `useLayout` ≠ false + wpis ma `outPath` → **`outPath`** (struktura folderu zmodyfikowanego,
   np. `romfs/…`, `exefs/…`); w pozostałych przypadkach `outRel` (ścieżka znaleziona w folderze głównym; dla nowych plików – przesunięcie prefiksu).
   Tryb **inplace** zawsze używa `outRel`, bo nadpisuje oryginały tam, gdzie leżą.
   Zapis: tryb **folder** – `<baza>/<finalRel>` (od 1.17.0: jeśli taki plik już istnieje i kopia jest włączona, najpierw jest KOPIOWANY do `<folder wyjściowy>/_xdp_backup/<data>/<finalRel>`, chyba że jest identyczny);
   tryb **inplace** – oryginał do `<root>/_xdp_backup/<RRRRMMDD-GGMMSS>/<outRel>`
   (jeśli kopia włączona; ścieżka = `finalRel`), potem nowy plik na miejsce (przy błędzie następuje przywrócenie). Dotyczy też kopii „bez zmian”/„już załatane” (`copyUnlessSame` / `CopyUnlessSame`).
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
- **Klucz `.exe` (1.8.0, 3. rodzaj patcha):** `Engine.ReadKeyFooter` / `ReadKey` / `IsKeyFile` / `ResolveKeyPatch` / `MakeKey` (+ `OwnStubLength` – długość programu bez wcześniejszego patcha lub klucza). `Program.Main` widzi stopkę `XDPEXE02` → tryb „wbudowany” z flagą `keyMode`, `OpenPatchZip` otwiera `.xdp` **leżący obok klucza** (po weryfikacji rozmiaru i SHA-256) – bez wypakowywania czegokolwiek do `%TEMP%`. W oknie: podtytuł „Klucz uruchomienia patcha…”, krok „1. Klucz (patch leży obok programu)”, pole patcha „(klucz – plik .xdp leży obok programu)”. W „Buduj patch” checkbox **„Utwórz klucz .exe…”** (`BuildOptions.MakeKey` → `BuildResult.KeyFile/KeyError/KeyHashes`, dopisywany do `<patch>.sha256`). Patrz §6b.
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
- **Oryginał = folder lub plik (1.9.0):** krok 2 okna ma dwa przyciski – „Folder…” (`bRoot`, `FolderPicker`) i „Plik…” (`bRootFile`, `PickAnyFile` – `OpenFileDialog`, dowolny typ); etykieta kroku:
  „2. Oryginał (folder lub plik)” (Mini) / „2. Oryginał (folder główny albo pojedynczy plik)” (Lite). `SuggestOut` dla pliku podpowiada `<folder>\<nazwa bez rozszerzenia>_patched`.
  `Engine.Apply` ustawia pole `rootFileAbs` (ścieżka pliku), `Plan(m, rootDir, rootFile)` woła `MatchSingleFile`, `FinishFile` odrzuca nadpisanie oryginału. Napisy specyficzne dla wariantu nadal w `#if APPLY_ONLY`.
- **Silniki w Lite (1.12.0 → 1.13.0):** `Engine.HasTool(name)` / `ExtractTool` (zasoby `xdelta3.exe`, `hdiffz.exe`, `hpatchz.exe` → folder roboczy), `RunHdiff`, `DecodeHdiff`, `MakeHdiffDelta`, `HdiffArgs`
  (poziom okna 0/3/6/9 → `-c-no` / `zstd-12` / `zstd-21` / `lzma2-9`, `-SD`, `-m-6` do 1 GiB potem `-s-64`, `-p-4`), `CheckEngine` (patch HDiffPatch bez `hpatchz.exe` w EXE = czytelny błąd).
  **Wybór silnika (1.13.0):** `BuildOptions.DeltaEngine` (`"xdelta3"`/`"hdiffpatch"`), `bool useH = HdiffFlavor || o.DeltaEngine == "hdiffpatch"` w `Engine.Build`; w oknie „Buduj patch” rząd **„Silnik delt”** (`rbEngX`/`rbEngH`;
  HDiffPatch nieaktywny, gdy EXE nie ma `hdiffz.exe`; wydanie `HDIFF` ma tylko HDiffPatch), przy HDiffPatch nieaktywna kompresja wtórna xdelta, aktywna opcja **„zapisz też surowe delty .hdiff”** (`BuildOptions.RawHdiff`, `SaveRawHdiff`,
  wynik `BuildResult.Engine`/`RawHdiffPath`). Zmienne `XDP_XDELTA3`, `XDP_HDIFFZ`, `XDP_HPATCHZ` wskazują narzędzia w testach/diagnostyce. `HdiffFlavor` (stała kompilacji `/define:HDIFF`) zostaje dla osobnych programów „HDiff Patcher”.
- **`.xdp` i `.hdiff` w jednym oknie (1.14.1, Lite i Mini):** pole „Patch” w `MainForm` przyjmuje plik `.xdp`, `.exe` z patchem, **plik `.hdiff`/`.hpatch`** albo **folder z plikami `.hdiff`** (przyciski „Plik…” i „Folder…” – `bPatch`, `bPatchDir`; przeciąganie pliku/folderu; argument wiersza poleceń).
  `LoadPatchInfo` woła `Engine.IsRawHdiffPath` (rozszerzenie albo nagłówek `HDIFF`, folder z `*.hdiff`) i ustawia `rawMode`; wtedy „Zastosuj patch” → `StartApplyRaw` → `Engine.ApplyRawHdiffAuto(oryginał, delta, folder wyjściowy)` (hpatchz wbudowany w EXE).
  Zasady trybu raw: „Gdzie zapisać” to **folder**; dla delty pliku nazwa wyniku = nazwa oryginału (bez oryginału: nazwa delty bez `.hdiff`; w folderze oryginału `*_patched` – **oryginał nigdy nie jest nadpisywany**);
  folder delt i delta całych folderów (`HDIFF19`) zapisują do wskazanego folderu; „W miejscu”, kopia zapasowa, „Ignoruj niezgodność”, „Sprawdź patch” i „Zapisz jako .exe” są wyłączone (brak manifestu `.xdp`).
  Dawne okno „Sam plik .hdiff” (`RawHdiffForm`, przycisk „Plik .hdiff…”, 1.14.0) zostało **usunięte** – nie dodawaj osobnych okien dla formatów, które da się wskazać w głównym polu.
- **Przeciąganie plików i folderów (1.17.0, Lite i Mini, oba okna):** WinForms przyjmuje upuszczenie tylko na kontrolce z `AllowDrop = true` – `TextBox`, panele i przyciski domyślnie je **odrzucały**, a samo okno nie wiedziało, na które pole upuszczono
  (efekt: „działa tylko do zmodyfikowanego pliku, do oryginału nie”). Klasa **`DropHelper`** (`Target`, `HookAll`, `First`, `Paths`): każde pole i jego przyciski/etykieta mają **własny cel** –
  `MainForm`: *Patch* → `DropOnPatch`, *Oryginał* (folder albo plik DOWOLNEGO typu, także `.exe`) → `DropOnOriginal`, *Gdzie zapisać* → `DropOnOutput` (przełącza na „nowy folder”);
  `BuildForm`: *Zmodyfikowane* → `DropOnMod`, *Oryginał* → `DropOnOrig` (w 3. rodzaju dokłada kolejne pozycje), *Plik patcha* → `DropOnOut`. Pozostałe kontrolki (`HookAll`) przekazują upuszczenie do ogólnej obsługi okna
  (`DropGeneral` / `OnDrop`: `.xdp/.hdp/.exe/.hdiff/.hpatch` = patch, inny plik albo pierwszy folder = oryginał, drugi folder = wyjście). **Nowych kontrolek nie zostawiać bez `HookAll`** (wołany na końcu konstruktora po `Shell.Attach`).
- **Kopia zapasowa w Lite/Mini (1.17.0):** `cbBackup` jest aktywny zawsze (nie tylko „w miejscu”), podpowiedź (`ToolTip`) opisuje oba tryby; `Engine.FinishFile` / `CopyUnlessSame` → `CopyToBackup` (kopiowanie + kontrola rozmiaru) i `SameContent`;
  surowe `.hdiff` – `Engine.RawBackup` / `LastRawBackup` (okno pokazuje „Kopie zapasowe: …”).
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
- **Po każdej zmianie `lite/XdpLite.cs`: `bash scripts/litetest/compile.sh`** (cały plik, Lite + Mini, C# 5). Metody **statyczne** silnika nie mogą wołać metod instancyjnych (`HashFileMulti`, `Check`, `Log` – używaj `Sha256OfFile`), a `Stream.Read` przyjmuje `int` (rzutuj `long`).
- (1.18.0) Skrypty dla Linuksa / macOS: `build.sh`, `run.sh`, `build-hdiff.sh`, `run-hdiff.sh`, `xdp`, `scripts/termux-setup.sh` – **LF**, ASCII, `chmod +x`, bash 3.2 (zasady w §3). Zmiana w `build.bat` ⇒ sprawdź, czy `build.sh` robi to samo (i odwrotnie); nowe pliki binarne silników – dopisz do `extraResources.filter` w **obu** rodzinach konfiguracji (`electron-builder*.yml` z `.exe`, `electron-builder-unix*.yml` bez).
- (1.18.0) Nowe polecenie trybu konsolowego = funkcja w `scripts/xdp-cli.cjs` wołająca `electron/core` + test w `selftest.cjs` (sekcja 1.18.0, CLI end-to-end dla obu silników). Nie kopiuj logiki patchowania do CLI.
- (1.18.0) `package.json` i `vite.config.ts` nadal nie są edytowane ręcznie – skrypty `.sh` używają `npm run build` i `npx electron-builder`, tak jak `.bat`.
- Lite: kolory tylko z `Theme.*`, nigdy `Color.FromArgb` na sztywno w kontrolkach (poza gradientem paska postępu).

## 10. Znane ograniczenia / pomysły na rozwój
- **HDiffPatch (1.12.0+):** `hdiffz`/`hpatchz` pracują na plikach, więc budowa/stosowanie zapisuje deltę w pliku tymczasowym (folder roboczy obok wyniku); delty bardzo dużych plików (-m) potrzebują sporo RAM (powyżej 1 GiB program przełącza się na tryb strumieniowy `-s`).
  Surowe `.hdiff` stosuje pełna wersja (przełącznik w „Zastosuj”) oraz – od 1.14.1 – **Lite i Mini w głównym oknie** (pole „Patch”); w trybie raw nie ma „W miejscu” ani weryfikacji `.xdp` (od 1.17.0 jest za to kopia zapasowa istniejących plików wyniku) (delta nie ma manifestu – hpatchz sprawdza własne sumy, SHA-256 wyniku pojedynczego pliku pokazuje dziennik). Pobieranie HDiffPatch wymaga internetu (albo `bin\\hdiffz.exe` + `bin\\hpatchz.exe` ręcznie).
- Wydanie Lite z oboma silnikami jest większe (ok. 2,5 MB zamiast 0,45 MB), bo osadza `hdiffz.exe` (1,5 MB). Kto go nie potrzebuje, może zbudować Lite bez HDiffPatch (brak pobrania ⇒ rząd „HDiffPatch” jest nieaktywny).
- Oryginał jako pojedynczy plik (1.9.0) dopasowuje tylko JEDEN wpis patcha; pozostałe delty są pomijane („brak źródła”). Aby zastosować cały patch wieloplikowy, wskaż folder.
- Brak obsługi usuwania plików (patch tylko dodaje/zmienia). Pomysły: wpis `type:"delete"` (format v4), skrypt/komenda po patchu, podpis patcha.
- Tryb pary plików: w trybie „w miejscu” wynik trafia pod nazwą **oryginału** (zasada §7.4) – zmiana nazwy działa w trybie „nowy folder”.
- Samodzielny `.exe` zawiera cały program Lite (~0,4–0,6 MB) + patch; nie jest podpisany.
- Brak wsparcia dla pojedynczych plików `.xdelta` z DeltaPatchera/xdelta CLI (można dodać tryb „klasyczny”).
- (zmienione w 1.18.0) Wersje **Lite / Mini** i samodzielne patchery `.exe` – tylko Windows. Linux / macOS: pełna wersja i wydanie HDiff (Electron) + `xdp`; macOS `.dmg` buduje się tylko na macOS i jest niepodpisany; Linux arm32 / ia32 nie ma oficjalnych binarek xdelta3 (użyj `--system`).
- **Android:** brak okna / APK (Electron i WinForms nie działają na Androidzie); jest `xdp` w Termux. Natywna aplikacja = osobny projekt (§20, plan A/B).
- Linux AppImage wymaga FUSE 2 (`libfuse2`) albo `--appimage-extract-and-run`; na Ubuntu 24.04 (AppArmor) okno działa dzięki `--no-sandbox` ustawianemu przez `main.cjs`.
- xdelta 3.3.0 wymaga Windows 8+ (Windows 7 nie jest wspierany).
- Pliki bez zmian dołączone do patcha powiększają go o pełny rozmiar tych plików (nie są delta-kodowane – delta „identyczna” niczego by nie odtworzyła).
- Wersja Lite: brak podglądu dopasowania; ścieżki dłuższe niż 260 znaków mogą wymagać włączenia długich ścieżek w Windows.
- Patche zbudowane starszą wersją (< 1.2.0, format v1/v2) nie mają `outPath` – po zastosowaniu foldery typu `romfs/` nie są odtwarzane
  (UI pokazuje ostrzeżenie). Rozwiązanie: zbudować patch ponownie wersją ≥ 1.2.0.
- Aplikacje nie są podpisane cyfrowo (SmartScreen może ostrzegać).

## 11. Dziennik zmian
- **1.18.0** (Linux, macOS, tryb konsolowy / Android; projekt z `21/` rozwijany, nie budowany od nowa – wszystkie pliki, `.bat`, `.ps1`, `.cs`, ikony i testy zachowane)
  - **Linux / macOS:** `build.sh`, `build-hdiff.sh`, `run.sh`, `run-hdiff.sh` + `electron-builder-unix.yml` / `electron-builder-unix-hdiff.yml` (AppImage, tar.gz, deb, dmg, zip); binarki bez `.exe` w `extraResources`; `linux.executableName` (zamiast `react-vite-tailwind`), `desktopName`.
  - **`get-xdelta.cjs` wieloplatformowy** (Windows bez zmian: `bin/xdelta3.exe` + `xdelta3.version`; Linux/macOS: `bin/xdelta3` + `xdelta3.unix.version`), `scripts/dl-util.cjs` (czytnik `.tar.gz` bez zależności), `--platform`, `XDP_ARCH`, `--system`; `get-hdiffpatch.cjs` wybiera platformę hosta (macOS – binarki uniwersalne).
  - **Tryb konsolowy `xdp`** (`scripts/xdp-cli.cjs`, `xdp`, `xdp.cmd`) i **Android (Termux)**: `scripts/termux-setup.sh`.
  - **`main.cjs`:** `--no-sandbox` dla AppImage / `XDP_NO_SANDBOX=1` (Linux). **UI:** baner podglądu wymienia `.sh`/Termux; opisy samodzielnego `.exe` zaznaczają „dla Windows”.
  - **Testy:** `selftest.cjs` – sekcja 1.18.0 (~80 kontroli: składnia/LF/ASCII/`chmod` skryptów `.sh`, `xdp.cmd`, oba `electron-builder-unix*.yml`, nietknięty `electron-builder.yml`, czytnik tar.gz, `get-xdelta`/`get-hdiffpatch`, CLI end-to-end dla xdelta3 i HDiffPatch: build → info → check (zgodny/zły oryginał) → apply bajt-w-bajt → hash).
  - **Weryfikacja pakowania:** `bash build.sh dir` i `bash build.sh full` na Linuksie x64 → `release/linux-unpacked` (z `resources/bin/{xdelta3,hdiffz,hpatchz}`), `.AppImage` (ok. 117 MB) i `.tar.gz`.
  - **Dokumentacja:** §1 (tabela platform), §2b, §3 (Linux/macOS/Android, CLI), §9, §10, §14, **§20 (przegląd budowy + plan natywnego Androida)**. Wersja pakietu (`VERSION`): **1.18.0**. Format `.xdp`, stopki `.exe`, wszystkie `.bat`/`.ps1` – **bez zmian**.
- **1.17.0** (poprawka przeciągania w Lite/Mini + kopia zapasowa w każdym trybie; projekt z `20/` rozwijany, nie budowany od nowa)
  - **Przeciąganie (Lite/Mini):** naprawiony błąd „upuszczenie działa tylko na zmodyfikowany plik, na oryginał nie” – patrz §8 (`DropHelper`, osobny cel dla każdego pola w obu oknach, reszta okna przez `HookAll`). Plik `.exe` upuszczony na pole „Oryginał” jest oryginałem (nie patchem).
  - **Przeciąganie (pełna wersja):** `ApplyTab` przyjmuje upuszczenie w całej zakładce (`onTabDrop`: patch → oryginał → folder wyjściowy), `PathPicker` zatrzymuje propagację, gdy sam obsłużył upuszczenie.
  - **Kopia zapasowa:** dostępna w trybie „nowy folder” (Lite, Mini, pełna wersja; `apply.cjs`: `backupCopy`, `sameContent`, `backupBase`) oraz dla surowych `.hdiff` w Lite/Mini; zapamiętywana w `settings.ini`; szczegóły w §1 i §7.4.
  - **Testy:** `selftest.cjs` (nowe: nadpisywany plik wyniku → `_xdp_backup`, identyczny nie jest kopiowany, `backup:false`, kontrole `XdpLite.cs`), `litetest/run.sh` (sekcja „nowy folder + kopia zapasowa”; poprawiony przestarzały test „plik wykonawczy + oryginał jako plik” – od 1.10.0 patch z opisem oryginału wymaga folderu).
  - **Dokumentacja:** uzupełnione brakujące wpisy 1.15.0 i 1.16.0 (poniżej) oraz audyt §19. Wersja pakietu (`VERSION`): **1.17.0**. Format `.xdp`, stopki `.exe`, wszystkie `.bat`/`.ps1` – **bez zmian**.
- **1.16.0** (uzupełnione w 1.17.0 na podstawie kodu): wspólny układ okien `Shell` (część z polami przewijana, stały dolny pasek z przyciskami i postępem, `MinimumSize`, `Shell.FitHeight`); numer wersji z pliku `VERSION` (`electron/core/version.cjs`, `build-lite.ps1`, `build.bat`),
  bo `package.json` bywa nadpisywany szablonem `0.0.0`; wydanie HDiff zapisuje kontener jako `*.hdp` (ten sam format co `.xdp`, wszystkie wydania czytają oba rozszerzenia), `Brand.Ui()` usuwa z napisów zdania o xdelta i zamienia `.xdp` → `.hdp`, wiersze „Silnik delt” i „Kompresja wtórna” są w wydaniu HDiff ukryte.
- **1.15.0** (uzupełnione w 1.17.0 na podstawie kodu): 3. rodzaj patcha („oryginał inny”) przyjmuje **kilka plików i/lub folderów** jako oryginał (`rootType:"multi"`, `OrigPaths`; przyciski „Dodaj…”, pozycje rozdzielane `|`) oraz **warunek uruchomienia** `require`: `all` / `any` / `min` (`lock.cjs`, `ReadLock`/`VerifyOriginal`);
  format wyniku „same `.hdiff`” działa we wszystkich trzech rodzajach, klucz oryginału leży obok delt (`<plik>.hdiff.lock.json` / `<folder>\_original.lock.json`, `Engine.ReadLockSidecar`), pojedynczy plik w rodzajach z pełnymi kopiami → `<nazwa>.hdiff`; trzeci silnik w oknie „Buduj patch”: HDiffPatch z samymi `.hdiff` (`rbEngHR`).
- **1.14.1** (naprawa budowy 17: korzeń projektu, ikony, `.hdiff` + `.xdp` w jednym oknie Lite/Mini)
  - **Struktura:** wersja `17/` zagnieździła projekt w `17/xdelta-patcher/` (+ obcy szkielet Next.js: `drizzle.config.json`, `next.config.ts`, `src/app`, `src/db`…). Przywrócony układ z `15/`–`16/`: **wszystkie `.bat`, `scripts/`, `electron/`, `lite/`, `src/` w korzeniu**, obok `package.json`.
  - **Ikony:** przywrócone `build/icon.png` i `lite/icon.ico` (zgubione w 17 → `build-lite.bat` pisał „brak lite\icon.ico i build\icon.png – EXE bedzie bez ikony”); pełna wersja ustawia ikonę okna (`BrowserWindow.icon`) i pakuje `build/icon.png`.
  - **Lite / Mini:** `.xdp` i `.hdiff` w **jednym oknie** (patrz §8) – usunięty przycisk „Plik .hdiff…” i osobne okno `RawHdiffForm`; nowe `Engine.IsRawHdiffPath`, `FileStartsWith`, `DescribeRawHdiff`, `ApplyRawHdiffAuto`; `MainForm`: `rawMode`, `bPatchDir`, `StartApplyRaw`, `FinishedRaw`, podpowiedź folderu wynikowego (`SuggestOut`), przeciąganie folderu z `.hdiff`.
  - **Pełna wersja:** okno wyboru patcha przyjmuje także `.hdiff`/`.hpatch` (przełącza na stosowanie delty), opisy pól mówią o `.xdp / .hdiff`.
  - **Testy:** `selftest.cjs` (nowe asercje o jednym oknie), `litetest/Test.cs --raw-auto` + sekcja w `run.sh`; `compile.sh` – 4 warianty bez błędów i ostrzeżeń.
  - **Zachowano wszystkie pliki projektu** (`.bat`, `.ps1`, Electron, React, Lite, testy); format `.xdp` v1–v6 i stopki `.exe` **bez zmian**. Wersja pakietu **1.14.1** (`npm version 1.14.1 --no-git-tag-version`).
- **1.14.0** (kod dodany w folderze `17/`; dokumentacja uzupełniona dopiero w 1.14.1)
  - **Format wyniku budowy** (`options.output`: `xdp` | `both` | `hdiff`; stare `rawHdiff:true` = `both`) i układ surowych delt folderów (`options.rawLayout`: `files` = `<patch>-hdiff/<ścieżka>.hdiff`, `dir` = jeden plik `HDIFF19` – natywna różnica folderów); „same `.hdiff`” tylko dla silnika HDiffPatch i rodzaju „zmiany względem oryginału”. Nowy `electron/core/rawhdiff.cjs`.
  - **Stosowanie bez `.xdp`:** `hpatchz` także dla delt folderów (`HDIFF19`) i delt bez oryginału (nowy plik = skompresowana kopia: `hdiffz "" nowy delta`); `hdiff:applyFolder`, `hdiff:inspect`; w UI `SourceSwitch`, `OutputFormatCard`, rozbudowana `RawHdiffCard`.
  - **Lite:** `BuildOptions.OutputFormat`, `Engine.ApplyRawHdiff`, `FindOriginal`, `MakeHdiffNew`; (okno „Sam plik .hdiff” – zastąpione w 1.14.1 polem w głównym oknie).
- **1.13.0** (naprawa „pełna wersja nie działa” + wybór silnika w Lite/Mini + opis plików HDiffPatch)
  - **Naprawa pełnej wersji (brak HDiffPatch):** `electron-builder.yml` nie pakował `hdiffz.exe`/`hpatchz.exe` (filtr `extraResources` znał tylko xdelta3 i wzorce), `build.bat`/`run.bat` nie wołały `get-hdiffpatch.cjs`,
    a plik `bin/hdiffpatch.version` z repozytorium (`5.1.3-linux64`) wprowadzał w błąd skrypt. Skutek: czerwony baner „Nie znaleziono HDiffPatch (hdiffz.exe)…” w każdej zakładce i niemożność zbudowania patcha HDiffPatch.
    Teraz: filtr pakuje oba pliki; `build.bat`/`run.bat` pobierają HDiffPatch (błąd nie przerywa pełnej wersji); `hdiffpatch.cjs` ma **`install()`** (samopobieranie do `<userData>/bin`, automatycznie przy starcie okna / pierwszym użyciu / przyciskiem
    „Pobierz HDiffPatch”, IPC `engine:install`); brak HDiffPatch to **żółte ostrzeżenie**, nie błąd – xdelta3 działa niezależnie. W wydaniu „hdiff” (jedyny silnik) pozostaje czerwone.
  - **Brakujące skrypty z 1.12.0 dopisane:** `build-hdiff.bat`, `run-hdiff.bat`, `electron-builder-hdiff.yml` (UI już się do nich odwoływało); `build.bat` (menu 1–6: full / lite / mini / hfull / hlite / all), `build-lite.bat` (warianty `lite|mini|both|hlite|hmini|hdiff|all`),
    `scripts/build-lite.ps1` (osadza `hpatchz.exe` i `hdiffz.exe`, pobiera HDiffPatch, warianty HDiff z `/define:HDIFF`, wzorce `HdiffApply.exe`/`HdiffLite.exe`).
  - **Wybór silnika w Lite** (okno „Buduj patch”: xdelta3 / HDiffPatch, `BuildOptions.DeltaEngine`) i stosowanie obu silników w Lite Mini; `CheckEngine` akceptuje `XDP_HPATCHZ` (testy).
  - **Surowe pliki `.hdiff`:** `options.rawHdiff` (pełna wersja + Lite), `hdiffpatch.applyRaw` + IPC `hdiff:applyRaw` + karta `RawHdiffCard` w „Zastosuj”; opis różnicy `.hdiff` ↔ `.xdp` w UI (karta „Silnik delt”), w README sekcji o silnikach i w §6c.
  - **Karta „Silnik delt”** w zakładce „Buduj” widoczna od razu (wcześniej wybór silnika był ukryty w zwiniętych „Opcjach zaawansowanych”).
  - **Testy:** `selftest.cjs` (+ ~15 asercji: surowe `.hdiff`, `applyRaw`, `install`, skrypty, konfiguracje), `litetest/run.sh` (Lite buduje/stosuje oba silniki; Node stosuje patche Lite), `compile.sh` (4 warianty C#).
  - **Zachowano wszystkie pliki projektu** (`.bat`, `.ps1`, Electron, React, Lite, ikony, testy) – zmiany punktowe i addytywne. Format `.xdp` v1–v6 i stopki `.exe` **bez zmian** (zgodność w obie strony).
  - Wersja pakietu **1.13.0** (`npm version 1.13.0 --no-git-tag-version`).
- **1.12.0** (drugi silnik: HDiffPatch + wydanie „hdiff”; kod i testy – skrypty `.bat`/`.ps1` zostały uzupełnione dopiero w 1.13.0)
  - `electron/core/hdiffpatch.cjs` (hdiffz/hpatchz, kompresje zstd/lzma2/lzma/zlib/ldef/bzip2/no, formaty `-SD`/`-WD`/HDIFF13, tryby `-m`/`-s`), `flavor.cjs` (wydania `full` i `hdiff`), format **v6** (`manifest.engine`), `scripts/get-hdiffpatch.cjs`,
    UI: wybór silnika i opcje HDiffPatch (`BuildOptionsPanel`), `engine:info`, kontekst `engine.tsx`; Lite: `HDIFF`, `HasTool`/`ExtractTool`, `RunHdiff`, `MakeHdiffDelta`; test `compile.sh` w 4 wariantach.
- **1.11.0** – Lite: poziom kompresji (0/3/6/9) i kompresja wtórna xdelta (`-S`) w oknie „Buduj patch” (z awaryjnym ponownym liczeniem delty, gdy xdelta3 nie zna wybranej kompresji); pełne kopie pakowane deflate; manifest zapisuje `options.level/secondary`.
- **1.10.0** – 3. rodzaj patcha „Oryginał inny + zmodyfikowane pliki” (`lock.cjs`, `manifest.lock`, format **v5**, tylko `.xdp`): oryginał = dowolny plik/pliki/folder, porównanie SHA-256 albo rozmiarem; `apply:verifyOriginal`; stopka `XDPEXE03` (zgodność wsteczna).
- **1.9.0** (naprawa budowy Lite/Mini + oryginał jako folder LUB plik we wszystkich rodzajach patcha)
  - **Naprawa „nie da się zbudować Lite i Mini”** (`build.bat` → 4): `csc.exe` zgłaszał `CS1502/CS1503` (`Stream.Read(byte[], int, int)` z argumentem `long` w `Engine.ReadKey`)
    i `CS0120` (statyczne `Engine.MakeKey` wołało instancyjne `HashFileMulti`). Poprawki w `lite/XdpLite.cs`: rzutowanie `(int)(payloadLen - got)` oraz nowa statyczna `Engine.Sha256OfFile`.
    Przyczyna wpadki: 1.8.0 nie była kompilowana (brak Windows/.NET SDK w środowisku) – teraz każda zmiana przechodzi **`scripts/litetest/compile.sh`** (cały plik w C# 5, Lite + Mini; odtwarza oba błędy na starym kodzie).
  - **Oryginał = folder albo pojedynczy plik** przy stosowaniu **każdego rodzaju patcha** (zwykły `.xdp`, samodzielny `.exe`, klucz `.exe`): `apply.resolveRoot` + `matchSingleFile` (rdzeń),
    `Engine.MatchSingleFile` + `rootFileAbs` (Lite/Mini), przyciski „Folder…” / „Plik…” w pełnej wersji (`PathPicker kind="any"`) i w Lite/Mini, `rootIsFile` w wynikach (`types.ts`, `mock.ts`).
    Zasady dopasowania i zabezpieczenia – §7 pkt 0. Tryb „Bez oryginału” w zakładce „Buduj” przyjmuje także pojedynczy plik.
  - **Testy:** `selftest.cjs` (sekcja o pojedynczym pliku, ~14 asercji + kontrole Lite), `litetest/run.sh` (5 scenariuszy pliku w Lite i Mini), nowy `litetest/compile.sh`.
  - **Zachowano wszystkie pliki projektu** (`build.bat`, `build-lite.bat`, `run.bat`, `scripts/*.ps1`, Electron, React, Lite) – zmiany punktowe i addytywne, bez przebudowy od zera. Format `.xdp` (v1–v4) i stopki `XDPEXE01/02` **bez zmian**.
  - Wersja pakietu **1.9.0** (`npm version 1.9.0 --no-git-tag-version`).
- **1.8.0** (trzeci rodzaj patcha – plik wykonawczy „klucz”)
  - **3. rodzaj patcha: KLUCZ `.exe`** (§6b) – plik wykonawczy **bez żadnych danych patcha** (0 bajtów do wyciągnięcia),
    tylko opis JSON z nazwą/rozmiarem/SHA-256 wskazanego `.xdp` leżącego obok: stopka **`XDPEXE02`**
    (obok istniejącej `XDPEXE01` = samodzielny patcher z patchem w środku).
  - **Budowa (pełna wersja):** karta **„Rodzaj patcha”** w zakładce „Buduj” z trzema rodzajami:
    1. delta (oryginał + zmodyfikowane pliki), 2. bez oryginału (same zmodyfikowane pliki), 3. klucz `.exe`;
    opcja `makeKey` w `BuildOptions`, wynik `keyFile`/`keyError`/`keyHashes`, IPC **`patch:makeKey`**
    (`main.cjs`, `preload.cjs`, `bridge.ts`, `mock.ts`), sumy klucza dopisywane do `<patch>.sha256`.
  - **Stosowanie:** `exe.readKey` / `exe.resolveKey` (znalezienie `.xdp` obok klucza + weryfikacja rozmiaru i SHA-256),
    `patchfile.openPatch` zwraca `key:{exe,patch,name,fallback}`, `apply.inspect/verifyPatch` pokazują
    „klucz .exe – bez danych patcha”, `patchHashes` zwraca `key.patchSha256` zamiast `payloadHashes`;
    `extractPayload` i `makeExe` odrzucają klucz jako źródło.
  - **Lite / Mini:** `Engine.ReadKeyFooter/ReadKey/ResolveKeyPatch/MakeKey`, `IsKeyFile`, `OwnStubLength`,
    `OpenPatchZip` otwiera `.xdp` obok klucza (bez `%TEMP%`), tryb `keyMode` w oknie (napisy „Klucz …”,
    „(klucz – plik .xdp leży obok programu)”), checkbox **„Utwórz klucz .exe”** w „Buduj patch”.
  - **Testy:** `selftest.cjs` – sekcja „klucz uruchomienia patcha” (układ bajtów, znacznik, brak danych w kluczu,
    `resolveKey` + odrzucenie niezgodnego `.xdp`, stosowanie przez klucz, `build.run(makeKey)`, błędy `makeExe`/`extractPayload`).
  - **Dokumentacja:** §1, §4 (IPC), §6b (nowa), §11, §15. Wersja pakietu **1.8.0** (`npm version`).
    Zachowano **wszystkie** pliki projektu – zmiany są punktowe i addytywne, bez przebudowy od zera.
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
(1.9.0: w piaskownicy Vite/React program jest w korzeniu, a `dist/index.html` to podgląd interfejsu z atrapą backendu `mock.ts`; reszta tej sekcji opisuje starszą piaskownicę Next.js.)
W piaskownicy (Next.js + PostgreSQL) cały program leży w podfolderze `xdelta-patcher/` (w tej wersji – 1.8.0 – korzeń piaskownicy = korzeń projektu, czyli folder `8/` z repozytorium `danerx77/xd`).
Korzeń piaskownicy to osobna, cienka aplikacja webowa: `src/app/page.tsx` (opis, nowości, FAQ, lista plików, `AGENTS.md`), `src/app/api/download/route.ts` (ZIP projektu bez `node_modules`,
`dist`, `release`, `lite/obj` i pobieranych `.exe`) oraz `src/lib/project.ts`. Folder `xdelta-patcher/` jest wyłączony z `tsconfig.json` i `eslint.config.mjs` aplikacji webowej.
Kod desktopowy sprawdzamy własnymi narzędziami: `cd xdelta-patcher && npx tsc --noEmit && node scripts/selftest.cjs && npm run build`.
(1.14.1: w piaskownicy Vite/React **nie** ma podfolderu `xdelta-patcher/` – polecenia uruchamiamy w korzeniu projektu; podfolder z 17 był błędem struktury, patrz §18.)

**(1.18.0 – obecna piaskownica: Next.js + PostgreSQL):** korzeń piaskownicy jest ponownie cienką aplikacją Next.js (platforma wymaga `next build` i `/api/health`, a `package.json` korzenia nie wolno ręcznie zmieniać),
więc cały program leży w podfolderze **`xdelta-patcher/`** (zawartość 1:1 z folderu `21/` repozytorium `danerx77/xd` + zmiany 1.18.0). To jedyny powód zagnieżdżenia – w repozytorium GitHub program ma leżeć **w korzeniu folderu wersji** (jak `15/`–`21/`, patrz §18):
`build.bat`, `build.sh`, `package.json`, `electron/`, `lite/`, `src/` obok siebie. Dlatego korzeń piaskownicy udostępnia **`/api/download`** – ZIP w układzie repozytorium (bez podfolderu, bez `node_modules`/`dist`/`release`/`bin`/`lite/obj`, z bitem wykonywalności dla `.sh`/`xdp`),
**`/api/docs`** (ten plik) i stronę z opisem, tabelą platform i podglądem UI (`public/preview/index.html` = `dist/index.html` z atrapą `mock.ts`; odtwarzany po zmianach w `src/`: `cd xdelta-patcher && npm run build && cp dist/index.html ../public/preview/index.html`).
Aplikacja webowa: `src/app/page.tsx`, `src/app/api/{download,docs,health}/route.ts`, `src/lib/project.ts`; `xdelta-patcher/` jest wyłączony z `tsconfig.json` i `eslint.config.mjs` korzenia. Kod programu sprawdzamy w podfolderze:
`cd xdelta-patcher && npx tsc --noEmit && node scripts/selftest.cjs && npm run build` (wcześniej `node scripts/get-xdelta.cjs && node scripts/get-hdiffpatch.cjs`; po testach usuń `bin/`, `dist/`, `release/`, `node_modules/`).

## 15. Przegląd obecnej budowy (audyt przy wersji 1.8.0)

Zakres: cały folder **`8/`** repozytorium (`electron/core/*`, `main.cjs`/`preload.cjs`, `src/`, `lite/XdpLite.cs`, `build.bat`, `build-lite.bat`, `run.bat`, `scripts/*`, `electron-builder.yml`, `AGENTS.md`).
Zasada: **nic nie budowano od nowa** – wszystkie pliki projektu (w tym `.bat`, `.ps1`, `XdpLite.cs`, rdzeń Electron i interfejs React) zostały zachowane; zmiany są punktowe i addytywne.

Przegląd przy wersji **1.8.0** (poprzedni audyt: §12 = 1.2.0, §13 = 1.3.0, powyższa tabela = 1.7.0):

| Obszar | Stan zastany | Decyzja / zmiana w 1.8.0 |
|---|---|---|
| Dokumentacja | audyt §15 opisywał 1.7.0; kod i `package.json` były w 1.7.0 | uzupełniona o **1.8.0**: §1 (trzy rodzaje patcha), §4 (IPC `patch:makeKey`), **nowa §6b** (format klucza), §8 (Lite), §11 (dziennik), §15 (ten audyt); folder `7/` → `8/`; wersja pakietu 1.8.0 (`npm version`) |
| `build.bat` / `build-lite.bat` / `run.bat` | kompletne: `full\|lite\|mini\|all`, CRLF, ASCII, bez `find`, `goto` zamiast bloków `if (…)`; przechodzą lint w `selftest.cjs` | **bez zmian** (nie trzeba ich ruszać – klucz powstaje w rdzeniu, nie w skryptach) |
| `scripts/build-lite.ps1` | poprawny (wersja z `package.json`, `Ensure-Icon`, `/resource` bez cudzysłowu) | bez zmian – pobiera teraz wersję 1.8.0 automatycznie |
| `electron/core/exe.cjs` | tylko `XDPEXE01` (samodzielny patcher) i `extractPayload` | **nowy 3. rodzaj patcha**: `MAGIC_KEY = XDPEXE02`, `readFooter` z polem `kind`, `readKey`, `makeKey`, `resolveKey` (znalezienie `.xdp` obok + weryfikacja rozmiaru/SHA-256), `makeExe` odrzuca klucz jako źródło |
| `electron/core/patchfile.cjs` / `apply.cjs` | `.xdp` albo `.exe` z patchem w środku | `openPatch` rozpoznaje klucz i otwiera wskazany `.xdp` (`key:{exe,patch,name,fallback}`, `embedded:false`); `inspect`/`verifyPatch` zwracają `key`, `patchHashes` – `key.patchSha256` zamiast `payloadHashes` |
| `electron/core/build.cjs` | `makeExe` (patch w środku `.exe`) | opcja **`makeKey`** → `<nazwa>-klucz.exe` obok `.xdp` + `keyFile`/`keyError`/`keyHashes` w wyniku i w `<patch>.sha256` |
| IPC (`main.cjs`, `preload.cjs`, `bridge.ts`, `mock.ts`) | biała lista kanałów bez klucza | dodany kanał **`patch:makeKey`** + `bridge.makeKey` + atrapa w `mock.ts` |
| Pełna wersja (React) | 3 zakładki, karta „Zawartość patcha” z checkboxami | karta **„Rodzaj patcha”** (3 rodzaje: delta / bez oryginału / klucz `.exe`), blokada checkboxa „samodzielny .exe” przy kluczu, wynik `keyFile` + sumy, w „Zastosuj” badge i opis „klucz .exe – bez danych patcha” |
| `lite/XdpLite.cs` (silnik) | `ReadFooter`/`MakeSelfExtractor`/`OpenPatchZip` tylko dla `XDPEXE01` | `ReadFooterCore(magic)`, `ReadKeyFooter`, `IsKeyFile`, `ReadKey`, `ResolveKeyPatch`, `MakeKey`, `OwnStubLength`; `OpenPatchZip` otwiera `.xdp` obok klucza; `MakeSelfExtractor` odrzuca klucz jako źródło |
| `lite/XdpLite.cs` (UI) | tryb „wbudowany” tylko dla patcha w środku | `keyMode` w `MainForm` (podtytuł, „1. Klucz (patch leży obok programu)”, pole „(klucz – plik .xdp leży obok programu)”), checkbox **„Utwórz klucz .exe…”** w „Buduj patch” (`MakeKey` → `KeyFile`/`KeyError`/`KeyHashes` w raporcie i w `.sha256`) |
| Silnik (`Engine`) i format `.xdp` | zgodny z rdzeniem Node (v1–v4, stopka `.exe`, sumy, brak oryginału) | format `.xdp` **bez zmian** (nadal v1–v4); zmieniona wyłącznie **stopka pliku wykonawczego** (dodany znacznik `XDPEXE02`) – patrz §6b |
| Skrypty/testy | `selftest.cjs` bez sekcji o kluczu | sekcja **„klucz uruchomienia patcha”** (15 asercji) + kontrola obecności `XDPEXE02`/`MakeKey`/`ResolveKeyPatch` w `XdpLite.cs` |

Zweryfikowane w tym środowisku (Linux, xdelta3 3.0.11 pobrany do testów): **`npx tsc --noEmit`** (czysto),
**`npm run build`** (interfejs pełnej wersji zbudowany, `dist/index.html`), **`node scripts/selftest.cjs`** – **WSZYSTKIE TESTY OK**
(cały rdzeń, wszystkie wcześniejsze scenariusze + nowa sekcja o kluczu, lint skryptów `.bat/.ps1`, kontrole Lite/Mini).
Wersja pakietu: **1.8.0** (`npm version 1.8.0 --no-git-tag-version` – `package.json` nie edytowany ręcznie).
**Nie zweryfikowano** (brak Windows/.NET SDK w środowisku): faktyczna kompilacja `csc.exe`, uruchomienie WinForms, `bash scripts/litetest/run.sh`
oraz praca `IFileOpenDialog` – na Windows uruchom `build-lite.bat` (opcja 3/`both`) i sprawdź: budowę obu wariantów, ikonę pliku i okna,
przycisk „Wybierz…”, a potem **klucz**: „Buduj patch” → rodzaj „Klucz .exe” → dwa pliki (`.xdp` + `-klucz.exe`) → dwuklik na kluczu → wskazanie folderu z oryginałem → wynik zgodny bajt-w-bajt.

Pomysły na dalszy rozwój: tryb CLI w Lite (`/root:`, `/out:`, `/run`), podpisanie EXE, klasyczne pliki `.xdelta`, własna ikona dla plików `.xdp` (skojarzenie w rejestrze).

## 16. Przegląd obecnej budowy (audyt przy wersji 1.9.0) – „nie da się zbudować Lite i Mini” + oryginał jako plik

Zakres: cały folder **`9/`** repozytorium `danerx77/xd` (`electron/core/*`, `main.cjs`/`preload.cjs`, `src/`, `lite/XdpLite.cs`, `build.bat`, `build-lite.bat`, `run.bat`, `scripts/*`, `electron-builder.yml`, `AGENTS.md`).
Zasada: **nic nie budowano od nowa** – wszystkie pliki (w tym `.bat`, `.ps1`, `XdpLite.cs`, rdzeń Electron, interfejs React, ikony) zostały zachowane; poprawki są punktowe.

Zgłoszony objaw (`build.bat` → 4, „WSZYSTKIE TRZY”): kroki 1–3 (npm, xdelta3, Vite) przechodzą, a krok Lite kończy się `[BLAD] Kompilacja wersji LITE MINI … nie powiodla sie`.

| Obszar | Stan zastany | Decyzja / zmiana w 1.9.0 |
|---|---|---|
| `lite/XdpLite.cs` → `Engine.ReadKey` (wiersz ~863) | `fs.Read(buf, got, payloadLen - got)` – `payloadLen` to `long`, a `Stream.Read` chce `int` (**CS1502/CS1503**) | `(int)(payloadLen - got)` |
| `lite/XdpLite.cs` → `Engine.MakeKey` (wiersz ~1005) | statyczna metoda wołała instancyjne `HashFileMulti` (używa `Check()`/anulowania) (**CS0120**) | nowa statyczna `Engine.Sha256OfFile(file)` (bez anulowania/postępu) |
| Dlaczego błąd przeszedł do użytkownika | audyt 1.8.0 zapisał „Nie zweryfikowano: kompilacja `csc.exe`” – kod 1.8.0 nie był kompilowany nigdzie | **`scripts/litetest/compile.sh`** kompiluje cały `XdpLite.cs` (Lite + Mini, C# 5, WinForms, `Shim.cs`) i jest wołany przez `run.sh`; na kodzie 1.8.0 pokazuje dokładnie te dwa błędy |
| Stosowanie patcha – oryginał | tylko **folder** (rdzeń: `assertDir`; Lite: `Directory.Exists`; UI: `PathPicker kind="folder"`) | folder **albo plik**: `apply.resolveRoot`, `matchSingleFile`, `rootIsFile`; Lite: `MatchSingleFile`, `rootFileAbs`, przyciski „Folder…”/„Plik…”; pełna wersja: `PathPicker kind="any"` (§7 pkt 0) |
| Trzy rodzaje patcha (delta / bez oryginału / klucz `.exe`) | budowa i stosowanie działały na folderach i parach plików; „Bez oryginału” tylko z folderu | stosowanie każdego rodzaju (także przez samodzielny `.exe` i klucz) działa na **folderze i na pliku**; „Bez oryginału” przyjmuje folder lub plik (`analyzeStandalone` już to obsługiwał) |
| Ochrona danych | – | wynik nie może nadpisać wskazanego pliku-oryginału w trybie „nowy folder” (`isRootFile`/`IsRootFile`); „w miejscu” robi kopię w `_xdp_backup` obok pliku |
| `build.bat` / `build-lite.bat` / `run.bat` / `scripts/build-lite.ps1` | kompletne, przechodzą lint w `selftest.cjs` (CRLF, ASCII, bez gołego `find`, poprawny `/resource`) | **bez zmian** – błąd leżał w C#, nie w skryptach; po poprawce `build.bat` → 4 ma zbudować wszystkie trzy EXE |
| Format `.xdp` i stopki `.exe` | v1–v4, `XDPEXE01`/`XDPEXE02` | **bez zmian** (zgodność wsteczna w obie strony) |
| Dokumentacja | opisywała 1.8.0 (`8/`) | zaktualizowana: §1, §2, §3 (testy, `compile.sh`), §4 (IPC), §7 (pkt 0), §8, §9, §10, §11, ten audyt; folder `8/` → `9/` |

Zweryfikowane w tym środowisku (Linux, xdelta3 3.1.0 zbudowany ze źródeł, .NET SDK 8): **`bash scripts/litetest/compile.sh`** (Lite i Mini – bez błędów i ostrzeżeń),
**`node scripts/selftest.cjs`** – **WSZYSTKIE TESTY OK** (w tym nowa sekcja „oryginał jako pojedynczy plik”), **`bash scripts/litetest/run.sh`** i **`APPLY_ONLY=1 bash scripts/litetest/run.sh`** – **WSZYSTKIE TESTY LITE OK**
(silnik Lite zgodny bajt-w-bajt z rdzeniem Node, także dla pliku jako oryginału: `.xdp`, klucz `.exe`, samodzielny `.exe`, „w miejscu”, inna nazwa pliku), `npx tsc --noEmit` (czysto), `npm run build` (interfejs pełnej wersji).
**Nie zweryfikowano** (brak Windows): faktyczne uruchomienie `csc.exe` z .NET Framework 4.x i okna WinForms. Na Windows uruchom `build.bat` → 4 (albo `build-lite.bat` → both) i sprawdź: trzy pliki w `release\\`,
okno Lite/Mini → krok 2 z przyciskami „Folder…” i „Plik…”, zastosowanie patcha na pojedynczym pliku (`.xdp`, `-klucz.exe` i samodzielny `.exe`).

Pomysły na dalszy rozwój: tryb CLI w Lite (`/root:`, `/out:`, `/run`), podpisanie EXE, klasyczne pliki `.xdelta`, własna ikona dla `.xdp`, zastosowanie patcha wieloplikowego do kilku zaznaczonych plików naraz.

---

## 17. Przegląd obecnej budowy (audyt przy wersji 1.13.0) – „HDiffPatch tworzy inne pliki niż .xdp”, „pełna wersja nie działa”, wybór silnika w Lite/Mini

Zakres: cały folder **`15/`** repozytorium `danerx77/xd` (rdzeń `electron/core/*`, `main.cjs`/`preload.cjs`, `src/`, `lite/XdpLite.cs`, wszystkie `.bat`, `scripts/*`, `electron-builder*.yml`, `AGENTS.md`).
Zasada: **nic nie budowano od nowa** – wszystkie pliki zachowano (`build.bat`, `build-lite.bat`, `run.bat`, `scripts/*.ps1`, Electron, React, `XdpLite.cs`, ikony, testy); zmiany punktowe i addytywne.

**Stan zastany (wniosek z przeglądu):** repozytorium było **niespójne** – kod 1.12.0 (rdzeń, UI, `XdpLite.cs`, `selftest.cjs`, `compile.sh`) znał HDiffPatch, a skrypty i dokumentacja zatrzymały się na 1.9.0.

| Obszar | Stan zastany | Decyzja / zmiana w 1.13.0 |
|---|---|---|
| Pełna wersja – baner „Nie znaleziono HDiffPatch” | `hdiffpatch.locate()` rzucał błąd, gdy `bin\\hdiffz.exe`/`hpatchz.exe` nie było; nic ich nie pobierało (`build.bat`/`run.bat` wołały tylko `get-xdelta.cjs`); UI pokazywał czerwony błąd w każdej zakładce | `install()` (samopobieranie do `<userData>/bin`), `engine:install`, żółte ostrzeżenie + przycisk „Pobierz HDiffPatch”, `build.bat`/`run.bat` wołają `get-hdiffpatch.cjs` |
| Pełna wersja – paczka EXE | `electron-builder.yml` → `extraResources.filter`: tylko `xdelta3.exe`, `XdpApply.exe`, `XdpLite.exe` (**bez** `hdiffz`/`hpatchz`) | dodano oba pliki (+ osobna konfiguracja `electron-builder-hdiff.yml`) |
| `bin/hdiffpatch.version` w repozytorium | `5.1.3-linux64` (artefakt środowiska testowego; `bin/` jest w `.gitignore`) | usunięty z projektu; `get-hdiffpatch.cjs`/`build-lite.ps1` porównują `<wersja>-windows64` i same go zapisują |
| Skrypty wydania „hdiff” | UI (`App.tsx`) odsyłał do `run-hdiff.bat`/`build-hdiff.bat`, których nie było; `exe.cjs` szukał `HdiffApply.exe`/`HdiffLite.exe`, których nikt nie budował; `compile.sh` budował `HDIFF` | dopisane `build-hdiff.bat`, `run-hdiff.bat`, `electron-builder-hdiff.yml`, warianty `hlite/hmini/hdiff/hstub` w `build-lite.ps1` |
| Lite / Mini – HDiffPatch | silnik wybierany tylko w czasie kompilacji (`/define:HDIFF`), `build-lite.ps1` nie osadzał `hpatchz.exe` ani `hdiffz.exe` ⇒ Lite/Mini **nie obsługiwały** HDiffPatch, mimo że kod w C# to potrafił | zasoby osadzane przez skrypt; **wybór silnika w oknie „Buduj patch”** (`DeltaEngine`), Mini stosuje oba silniki |
| „HDiffPatch tworzy inne pliki niż .xdp” | brak opisu; użytkownik nie wiedział, że `.hdiff` leży wewnątrz `.xdp` | opis w UI (karta „Silnik delt”), w sekcji o silnikach i §6c; **surowe `.hdiff`** (opcja budowy w pełnej i Lite) + stosowanie `.hdiff` w pełnej wersji |
| Wybór silnika w pełnej wersji | ukryty w zwiniętych „Opcjach zaawansowanych” | karta „Silnik delt” w zakładce „Buduj” |
| `AGENTS.md` | opisywał 1.9.0 (bez 1.10–1.12) | zaktualizowany do 1.13.0: wersje, silniki, format v5/v6, build, IPC, Lite, ograniczenia, dziennik zmian 1.10–1.13, ten audyt |
| Format `.xdp`, stopki `.exe` | v1–v6, `XDPEXE01/03` | **bez zmian** |

Zweryfikowane w tym środowisku (Linux; xdelta3 3.3.0 zbudowany ze źródeł `gcc xdelta3.c`; HDiffPatch 5.1.3 `linux64` z `get-hdiffpatch.cjs --platform linux64`; .NET SDK 8):
**`node scripts/selftest.cjs`** – WSZYSTKIE TESTY OK (w tym 1.13.0: surowe `.hdiff`, `applyRaw`, `install`, lint skryptów i konfiguracji), **`bash scripts/litetest/compile.sh`** (LITE/MINI/HDIFF/HDIFF_MINI – bez błędów i ostrzeżeń),
**`bash scripts/litetest/run.sh`** – WSZYSTKIE TESTY LITE OK (w tym „wybór silnika w Lite”: Lite buduje i stosuje patche obu silników, Node stosuje je bajt-w-bajt), `npx tsc --noEmit` (czysto), `npm run build` (interfejs).
**Nie zweryfikowano** (brak Windows): faktyczne `csc.exe` z .NET Framework 4.x i okna WinForms, `electron-builder` (pakowanie portable), pobieranie `windows64` przez PowerShell. Na Windows sprawdź: `build.bat` → 6 (albo osobno 1–5),
pełna wersja uruchomiona bez `bin\\hdiffz.exe` (powinna sama pobrać HDiffPatch), Lite → „Buduj patch” → „Silnik delt: HDiffPatch” → patch zastosowany w Mini.

Pomysły na dalszy rozwój: otwieranie surowych `.hdiff` także w Lite/Mini, wybór kompresji/formatu HDiffPatch w Lite (dziś stałe `-SD`, poziom z okna), tryb CLI w Lite, podpisanie EXE.

---

## 18. Przegląd obecnej budowy (audyt przy wersji 1.14.1) – „skrypty .bat mają być w folderze głównym”, brak ikon, `.hdiff` + `.xdp` w jednym oknie

Zakres: foldery **`15/`, `16/` i `17/`** repozytorium `danerx77/xd` porównane plik po pliku (`diff -r`), potem cały projekt (rdzeń `electron/core/*`, `main.cjs`/`preload.cjs`, `src/`, `lite/XdpLite.cs`, wszystkie `.bat`, `scripts/*`, `electron-builder*.yml`, `AGENTS.md`).
Zasada: **nic nie budowano od nowa** – wszystkie pliki z `17/xdelta-patcher/` zachowano i przeniesiono do korzenia; zmiany punktowe i addytywne.

| Obszar | Stan zastany (`17/`) | Decyzja / zmiana w 1.14.1 |
|---|---|---|
| Układ folderów | cały program w `17/xdelta-patcher/`, w `17/` obcy szkielet Next.js/PostgreSQL (`next.config.ts`, `drizzle.config.json`, `src/app`, `src/db`, własny `package.json`) | projekt w korzeniu jak w `15/`–`16/` (`.bat` obok `package.json`); szkieletu Next.js nie przenoszono |
| `build/icon.png`, `lite/icon.ico`, `.gitkeep` | **brak** (są w `16/`) – log `build-lite.bat`: „UWAGA: brak lite\icon.ico i build\icon.png – EXE bedzie bez ikony” | przywrócone z `16/`; test `selftest.cjs` sprawdza nagłówek ICO; okno Electrona dostaje ikonę, `build/icon.png` w `files` |
| Lite / Mini – `.hdiff` | osobny przycisk „Plik .hdiff…” i okno `RawHdiffForm` (plik, folder, wynik w trzech polach) | jedno pole „Patch” (`.xdp`/`.hdiff`/folder z `.hdiff`/`.exe`), `rawMode`, ten sam przycisk „Zastosuj patch”; okno usunięte (§8) |
| Pełna wersja – `.hdiff` | przełącznik `SourceSwitch` + `RawHdiffCard` w „Zastosuj”, ale okno wyboru patcha znało tylko `.xdp`/`.exe` | filtr `.hdiff`/`.hpatch` w `dialog:openPatch`, opisy pól, automatyczne przełączenie na deltę |
| `bin/hdiffpatch.version` | w repozytorium (artefakt `5.1.3-linux64`; `bin/` jest w `.gitignore`) | **nie** przenoszony – `get-hdiffpatch.cjs` i `build-lite.ps1` zapisują go same (`<wersja>-windows64`) |
| `AGENTS.md` | identyczny z `16/` (opisywał 1.13.0; bez `rawhdiff.cjs`, formatów wyniku, `SourceSwitch`…) | zaktualizowany do 1.14.1: §1, §2/2a, §3, §4, §8, §10, §11 (1.14.0 + 1.14.1), §14, ten audyt |
| Wersja pakietu | 1.13.0, choć kod 1.14.0 | **1.14.1** (`npm version`) |
| Format `.xdp`, stopki `.exe`, skrypty `.bat`/`.ps1` | v1–v6, `XDPEXE01/03` | **bez zmian** (zgodność w obie strony; lint `.bat` w `selftest.cjs` przechodzi) |

Zweryfikowane w tym środowisku (Linux; .NET SDK 8, xdelta3 3.3.0 z `gcc`, HDiffPatch 5.1.3 `linux64`): **`node scripts/selftest.cjs`** – WSZYSTKIE TESTY OK, **`node scripts/hdiff-raw-test.cjs`** – WSZYSTKIE TESTY .hdiff OK (9 grup),
**`bash scripts/litetest/compile.sh`** (LITE/MINI/HDIFF/HDIFF_MINI – bez błędów i ostrzeżeń), **`bash scripts/litetest/run.sh`** i **`APPLY_ONLY=1 bash scripts/litetest/run.sh`** – WSZYSTKIE TESTY LITE OK (w tym nowa sekcja „surowe .hdiff w głównym oknie”),
`npx tsc --noEmit` (czysto), `npm run build` (interfejs / podgląd webowy).
**Nie zweryfikowano** (brak Windows): faktyczne `csc.exe` z .NET Framework 4.x, wygląd i zachowanie okien WinForms, `electron-builder`. Na Windows sprawdź: `build-lite.bat` (log bez ostrzeżenia o ikonie; pliki `XDelta-Patcher-Mini-1.14.1.exe` i `…Lite-1.14.1.exe` z ikoną),
Mini → pole „Patch” → wskaż `.hdiff` (plik albo folder `…-hdiff`) → oryginał → folder → „Zastosuj patch”; to samo dla `.xdp` w tym samym oknie; brak przycisku „Plik .hdiff…”.

Pomysły na dalszy rozwój: „W miejscu” z kopią zapasową dla surowych `.hdiff`, weryfikacja SHA-256 wyniku folderu delt, tryb CLI w Lite, podpisanie EXE, własna ikona dla plików `.xdp`/`.hdiff` (skojarzenie w rejestrze).

## 19. Przegląd obecnej budowy (audyt przy wersji 1.17.0) – „przeciąganie ma działać wszędzie”, kopia zapasowa w Lite/Mini

Zakres: folder `20/` repozytorium `danerx77/xd` (kopia 1:1 → korzeń projektu; **nic nie budowano od nowa**, wszystkie `.bat`, `.ps1`, `electron/`, `src/`, `lite/`, `scripts/`, `build/`, `electron-builder*.yml` zachowane), przejrzane: `lite/XdpLite.cs` (silnik + oba okna), `electron/core/apply.cjs`, `src/tabs/ApplyTab.tsx`, `src/components/PathPicker.tsx`, testy i dokumentacja.

| Obszar | Stan zastany (`20/`) | Decyzja / zmiana w 1.17.0 |
|---|---|---|
| Przeciąganie w Lite/Mini – przyczyna | tylko okno (`Form`) miało `AllowDrop`; `TextBox`/panele/przyciski – nie, więc kursor „zakazu” nad polami, a upuszczenie obok trafiało do zgadywania po rozszerzeniu (pierwszy element = zmodyfikowane / patch) | `DropHelper`: własny cel dla każdego pola + `HookAll` dla reszty okna (§8); upuszczenie na „Oryginał” zawsze ustawia oryginał (także `.exe`, dowolny plik, folder) |
| Przeciąganie w pełnej wersji | tylko `PathPicker` (pole) – upuszczenie poza polem było ignorowane | `onTabDrop` w „Zastosuj”; `PathPicker` zatrzymuje propagację |
| Kopia zapasowa w Lite/Mini | pole **nieaktywne** (szare) w trybie „nowy folder”; działała tylko „w miejscu”; surowe `.hdiff` – brak | zawsze aktywne, zapamiętywane; „nowy folder”: kopiowanie nadpisywanych plików wyniku do `_xdp_backup` w folderze wyjściowym; surowe `.hdiff` też; identyczne pliki pomijane; kopia sprawdzana rozmiarem **przed** nadpisaniem |
| Kopia zapasowa w pełnej wersji | przełącznik widoczny tylko w trybie „w miejscu” | widoczny zawsze, ta sama zasada (`apply.cjs`) |
| `AGENTS.md` | opisywał 1.14.1, brak wpisów 1.15.0 i 1.16.0 (kod i `VERSION` – 1.16.0) | zaktualizowany: nagłówek, §1, §3, §7, §8, §10, §11 (1.15.0–1.17.0), ten audyt |
| Test `litetest/run.sh` „plik wykonawczy + oryginał jako plik” | **nieaktualny** (od 1.10.0 patch z opisem oryginału wymaga folderu; test oczekiwał sukcesu) – padał także na kodzie sprzed zmian | oczekuje czytelnego odrzucenia (komunikat „wskaż folder…”), nic nie jest zapisywane |
| Format `.xdp` v1–v6, stopki `XDPEXE01/03`, skrypty `.bat`/`.ps1`, ikony | – | **bez zmian** |

Zweryfikowane w tym środowisku (Linux; .NET SDK 8, xdelta3 3.1.0 zbudowany z `gcc`, HDiffPatch 5.1.3 `linux64`): **`node scripts/selftest.cjs`** – WSZYSTKIE TESTY OK,
**`bash scripts/litetest/compile.sh`** (LITE/MINI/HDIFF/HDIFF_MINI – bez błędów), **`bash scripts/litetest/run.sh`** – WSZYSTKIE TESTY LITE OK, `npx tsc --noEmit` (czysto), `npm run build`.
**Nie zweryfikowano** (brak Windows): faktyczne upuszczanie myszą na okna WinForms, `csc.exe` z .NET Framework 4.x, `electron-builder`. Na Windows sprawdź: `build-lite.bat` → Lite → przeciągnij folder/plik na pole „2. Oryginał” (także `.exe`) i na pole „3. Gdzie zapisać”;
„Buduj patch…” → przeciągnij osobno na „Zmodyfikowane” i „Oryginał”; w trybie „Nowy folder” zaznacz „Kopia zapasowa…”, zastosuj patch dwa razy do tego samego folderu (po zmianie jednego pliku wyniku powstaje `<wyjście>\_xdp_backup\<data>\…`).
Pamiętaj: po testach usuń `bin/` z plikami Linuksa (`hdiffz`, `hpatchz`) – nie mogą trafić do projektu.

Pomysły na dalszy rozwój: opcjonalna kopia zapasowa także dla `rawhdiff.cjs` w pełnej wersji, podgląd „co zostanie nadpisane” przed startem, tryb CLI w Lite, podpisanie EXE, skojarzenie plików `.xdp`/`.hdiff` z programem.

## 20. Przegląd obecnej budowy (audyt przy wersji 1.18.0) – „dokończ projekt, zachowaj .exe / .bat, dodaj Linux, macOS i (jeśli się da) Androida”

Zakres: folder **`21/`** repozytorium `danerx77/xd` (kopia 1:1 → `xdelta-patcher/`, patrz §14) – przejrzane: `build.bat`, `build-lite.bat`, `build-hdiff.bat`, `run*.bat`, `scripts/*` (w tym `get-xdelta.cjs`, `get-hdiffpatch.cjs`, `selftest.cjs`), `electron/main.cjs` + `core/*`,
`electron-builder*.yml`, `src/`, `lite/XdpLite.cs` (bez zmian), `AGENTS.md`. Zasada: **nic nie budowano od nowa** – wszystkie pliki zachowano, zmiany punktowe i addytywne.

| Obszar | Stan zastany (`21/`) | Decyzja / zmiana w 1.18.0 |
|---|---|---|
| Struktura | czysty projekt Vite + Electron w jednym folderze (bez obcego szkieletu Next.js – błąd z `17/` nie wrócił); `bin/hdiffpatch.version` = `5.1.3-linux64` (artefakt środowiska testowego, §17) | zachowana; **artefakt `bin/hdiffpatch.version` usunięty** (`bin/` jest w `.gitignore`, skrypty zapisują go same); w piaskownicy Next.js program w `xdelta-patcher/` (§14) |
| `get-xdelta.cjs` | tylko `xdelta3.exe` (Windows x86_64) – na Linuksie / macOS skrypt pobierał plik Windows | wieloplatformowy (Windows nietknięty), `--system`, `XDP_ARCH`; macOS i Linux: oficjalne `tar.gz` 3.3.0 (arm64 i x86_64) – sprawdzono pobranie, rozpakowanie i uruchomienie |
| `get-hdiffpatch.cjs` | domyślnie `windows64` | domyślnie platforma hosta; `--platform` bez zmian; macOS = binarki uniwersalne (Mach-O fat), Linux = statyczne |
| Rdzeń `electron/core` | już przenośny (`hdiffpatch.cjs` zna `linux64`/`macos`, `xdelta.cjs` szuka `xdelta3` w `resources/bin` i PATH) | bez zmian – tylko skrypty i pakowanie były „tylko Windows” |
| Pakowanie | tylko `win: portable`; `extraResources.filter` wyłącznie `*.exe` | `electron-builder-unix*.yml` (Linux/macOS), konfiguracje Windows nietknięte |
| Skrypty budowania | tylko `.bat` / `.ps1` | `build.sh`, `run.sh`, `build-hdiff.sh`, `run-hdiff.sh`, `xdp`, `termux-setup.sh` (LF, ASCII, bash 3.2) |
| Linux – start okna | AppImage / root / Ubuntu 24.04 bez user namespaces → Chromium kończy się błędem SUID sandbox | `--no-sandbox` przy `APPIMAGE` / `XDP_NO_SANDBOX=1` (`main.cjs`), `run.sh` ustawia dla root |
| Nazwa pliku wykonywalnego Linux | `react-vite-tailwind` (nazwa z szablonu `package.json`) | `linux.executableName: xdelta-folder-patcher` / `hdiff-folder-patcher` |
| Android | brak | tryb konsolowy `xdp` + `termux-setup.sh`; decyzja i plan poniżej |
| Testy | `selftest.cjs` (rdzeń, `.bat`, `.ps1`, Lite – statycznie), `hdiff-raw-test.cjs`, `litetest/*` (.NET) | + sekcja 1.18.0; stan wyjściowy `21/` na Linuksie: WSZYSTKIE TESTY OK (przed zmianami) |
| Format `.xdp` v1–v6, stopki `.exe`, `.bat`, `.ps1`, `XdpLite.cs`, ikony | – | **bez zmian** |

### Czy da się zbudować na Androida? – odpowiedź i uzasadnienie
1. **Aplikacja z oknem z tego kodu – nie.** Pełna wersja to Electron (Chromium + Node.js) – **Electron nie ma wersji dla Androida** (tylko Windows / macOS / Linux). Lite/Mini to WinForms (.NET Framework + `csc.exe`) – Windows.
   `electron-builder` nie ma celu `apk`. Wynik: `build.sh` na Androidzie/Termux jedynie wypisuje wskazówkę.
2. **Ten sam rdzeń w terminalu – tak (zrobione).** `electron/core` to czysty Node.js (+ `yauzl`/`yazl`), a silniki to małe programy CLI. W Termux działają `nodejs`, `xdelta3` (pakiet) i statyczne `hdiffz`/`hpatchz` (linux_arm64) → `xdp` buduje i stosuje te same `.xdp` / `.hdiff`.
3. **Plan natywnej aplikacji (nie zaimplementowany – osobny projekt):**
   - **A. Capacitor / WebView + wtyczka natywna** – interfejs React z `src/` bez zmian (warstwa `bridge.ts` ma już wymienny backend: Electron IPC albo `mock.ts`); backend: wtyczka Kotlin wołająca skompilowane przez **NDK** `xdelta3` i `hpatchz` (HDiffPatch ma oficjalne SDK `hdiffpatch_*_sdk_android_hpatchz.zip` – tylko stosowanie), dostęp do plików przez **SAF** (`ACTION_OPEN_DOCUMENT_TREE`), ZIP `.xdp` (`java.util.zip`), SHA-256 (`MessageDigest`). Nakład: przepisanie `patchfile/apply/match/checksum` (ok. 3 tys. linii JS) na Kotlin / TypeScript działający w WebView.
   - **B. Node.js dla Androida (nodejs-mobile / Capacitor-Node)** – uruchomienie `electron/core/*.cjs` prawie bez zmian w osadzonym Node; xdelta3/hdiffz jako binarki w `jniLibs`. Ryzyko: `spawn` z `jniLibs`, ograniczenia Scoped Storage (patrz SAF), rozmiar APK.
   - Niezależnie od wariantu: format patcha, `bridge.ts` i UI zostają – dlatego patche z telefonu będą otwierać się na PC i odwrotnie.

Zweryfikowane w tym środowisku (Linux x64, Node 22): **`node scripts/selftest.cjs`** – WSZYSTKIE TESTY OK (w tym sekcja 1.18.0), **`node scripts/hdiff-raw-test.cjs`** – WSZYSTKIE TESTY .hdiff OK, `npx tsc --noEmit` (czysto), `npm run build` (interfejs),
**`bash build.sh dir`** i **`bash build.sh full`** (electron-builder 26.18 / Electron 41: `release/linux-unpacked`, `.AppImage`, `.tar.gz`), `build.sh ui`, pobranie i rozpakowanie binarek xdelta3 (linux-x86_64/arm64, macos-arm64/x86_64) i HDiffPatch (linux64/linux_arm64/linux_arm32/macos).
**Nie zweryfikowano** (brak sprzętu): faktyczny start okna Electrona (środowisko bez bibliotek GUI – brak `libnspr4`), pakowanie `.dmg` na macOS (`build.sh` na Darwin), działanie `hpatchz` linux_arm64 w Termux na telefonie, `csc.exe`/WinForms/`electron-builder --win` (jak w §16–§19), `lite/XdpLite.cs` nie był zmieniany (`litetest/*` wymagają .NET SDK, którego tu nie ma).
Na komputerach docelowych sprawdź: **Linux** – `bash build.sh` → AppImage → otwórz okno, zbuduj i zastosuj patch (oba silniki); **macOS** – `bash build.sh` → `.dmg` → pierwsze uruchomienie (Otwórz), przy problemie z Apple Silicon `XDP_MAC_ADHOC=1`;
**Termux** – `bash scripts/termux-setup.sh` → `xdp doctor` (xdelta3 OK; HDiffPatch OK lub ostrzeżenie) → `xdp apply …` na `/sdcard`. Pamiętaj: po testach usuń `bin/` (pliki Linuksa), `dist/`, `release/`, `node_modules/` – nie mogą trafić do projektu.

Pomysły na dalszy rozwój: natywna aplikacja na Androida (plan A/B powyżej), podpis i notaryzacja macOS, własne ikony `.icns` / skojarzenia plików `.xdp`/`.hdiff` w AppImage/DMG, wydanie `.rpm` i Flatpak, CLI w Lite (Windows), `xdp` jako pakiet npm (`npx`).
