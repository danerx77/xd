export type LogLevel = "info" | "warn" | "error" | "success";

export interface ProgressEvent {
  stage: string;
  label: string;
  file?: string;
  fileIndex?: number;
  fileCount?: number;
  fileFrac?: number;
  overall: number;
}

export interface LogEvent {
  level: LogLevel;
  message: string;
  time: number;
}

export type BuildStatus = "exact" | "suffix" | "ambiguous" | "new";

export interface BuildRow {
  rel: string;
  size: number;
  status: BuildStatus;
  weak: boolean;
  /** tryb pary plików: oryginał ma inną nazwę/rozszerzenie niż plik zmodyfikowany (np. .txt → .jpg) */
  renamed?: boolean;
  /** plik jest identyczny z oryginałem (SHA-256) – „bez zmian” */
  identical?: boolean;
  origRel?: string;
  origSize?: number;
  storePath: string;
  candidates: string[];
}

export interface PrefixOffset {
  from: string;
  to: string;
  n: number;
}

export interface BuildAnalysis {
  /** true = tryb pary plików (dwa pojedyncze pliki zamiast dwóch folderów) */
  pair?: boolean;
  /** (1.6.0) analiza w trybie „bez oryginału” – wszystkie pliki trafią do patcha w całości */
  standalone?: boolean;
  rows: BuildRow[];
  counts: Record<BuildStatus, number>;
  identicalCount: number;
  modCount: number;
  origCount: number;
  offset: PrefixOffset | null;
}

/** Algorytmy sum kontrolnych (od 1.5.0). */
export type ChecksumAlgo = "crc32" | "md5" | "sha1" | "sha256" | "sha512";
export type Hashes = Partial<Record<ChecksumAlgo, string>>;

export const CHECKSUM_LABEL: Record<ChecksumAlgo, string> = {
  crc32: "CRC-32",
  md5: "MD5",
  sha1: "SHA-1",
  sha256: "SHA-256",
  sha512: "SHA-512",
};
export const CHECKSUM_ALL: ChecksumAlgo[] = ["crc32", "md5", "sha1", "sha256", "sha512"];

/** (1.12.0) Silnik delt: xdelta3 (VCDIFF) albo HDiffPatch (hdiffz / hpatchz). */
export type Engine = "xdelta3" | "hdiffpatch";
export const ENGINE_LABEL: Record<Engine, string> = { xdelta3: "xdelta3", hdiffpatch: "HDiffPatch" };

export type HdiffCompress = "no" | "zstd" | "lzma2" | "lzma" | "zlib" | "ldef" | "bzip2";
export type HdiffFormat = "sd" | "wd" | "std" | "vcd" | "bsd";
/** (1.14.0) Sumy kontrolne zapisywane w delcie HDiffPatch (`-C-…`; dotyczy różnicy folderów i formatu -WD). */
export type HdiffChecksum = "default" | "no" | "crc32" | "md5" | "xxh3" | "xxh128";
/** (1.14.0) Format wyniku budowy: sam patch .xdp / .xdp + pliki .hdiff / SAME pliki .hdiff (bez .xdp; tylko HDiffPatch). */
export type OutputFormat = "xdp" | "both" | "hdiff";
/** (1.14.0) Układ plików .hdiff dla folderów: osobny .hdiff dla każdego pliku albo JEDEN plik (natywna różnica folderów HDiffPatch, HDIFF19). */
export type RawLayout = "files" | "dir";
export type HdiffMode = "auto" | "m" | "s";

/** Opcje hdiffz (od 1.12.0). `-m` = wszystko w pamięci (najmniejszy patch), `-s` = strumień (szybko, mało RAM). */
export interface HdiffOptions {
  mode: HdiffMode;
  /** -m-<score> (0–4 binaria, 4–9 tekst) */
  matchScore: number;
  /** -s-<blok> w bajtach */
  matchBlock: number;
  format: HdiffFormat;
  compress: HdiffCompress;
  level: number;
  /** -p-<wątki> */
  threads: number;
  /** hdiffz sprawdza patch(stary, delta) == nowy (bez -d) */
  verify: boolean;
  /** (1.14.0) sumy kontrolne w delcie (`-C-…`) */
  checksum?: HdiffChecksum;
}

export type Secondary = "default" | "none" | "lzma" | "djw" | "fgk";

/** Tryb budowy: foldery (delty), para plików albo „bez oryginału” (tylko zmodyfikowane pliki, pełne kopie). */
export type BuildMode = "folders" | "files" | "solo";

export interface BuildOptions {
  /** (1.12.0) silnik delt – w wydaniu „hdiff” zawsze hdiffpatch */
  engine: Engine;
  hdiff: HdiffOptions;
  /** (1.13.0) HDiffPatch: zapisz obok .xdp także surowe delty .hdiff (para plików: <patch>.hdiff, foldery: <patch>-hdiff/…) */
  rawHdiff?: boolean;
  /** (1.14.0) format wyniku: „xdp” (domyślnie), „both” (.xdp + .hdiff), „hdiff” (tylko .hdiff, bez .xdp) */
  output?: OutputFormat;
  /** (1.14.0) układ plików .hdiff dla folderów (para plików zawsze = jeden plik .hdiff) */
  rawLayout?: RawLayout;
  level: number;
  secondary: Secondary;
  checksum: boolean;
  srcWindowMB: number;
  allowSuffix: boolean;
  /** dołącz do patcha pliki bez zmian (pełne kopie) */
  includeIdentical: boolean;
  /** zapisz w patchu nazwę wskazanego folderu ze zmodyfikowanymi plikami (folder główny) */
  includeRootFolder: boolean;
  /** zapisz w patchu strukturę folderu zmodyfikowanego (np. romfs/… + exefs/…) – wynik ją odtworzy */
  keepLayout: boolean;
  /** dodatkowo utwórz samodzielny patcher .exe (Lite + wbudowany patch) – nie dotyczy 3. rodzaju patcha */
  makeExe: boolean;
  /** (1.10.0) 3. rodzaj patcha „Oryginał inny + zmodyfikowane pliki”: powstaje TYLKO .xdp; opis dowolnego oryginału (plik/pliki/folder) leży w patchu i bez zgodnego oryginału patch się nie uruchomi */
  makeLocked?: boolean;
  /** (1.10.0) jak porównywać oryginał: suma kontrolna SHA-256 każdego pliku (dokładnie) albo sam rozmiar (szybko) */
  lockMethod?: LockMethod;
  /** (1.15.0) 3. rodzaj: kilka plików / folderów jako oryginał (pierwszy = `originalDir`) */
  lockPaths?: string[];
  /** (1.15.0) 3. rodzaj: ile plików oryginału trzeba wskazać przy stosowaniu (domyślnie „all”) */
  lockRequire?: LockRequire;
  lockMin?: number;
  /** dodatkowe sumy zapisywane w patchu obok SHA-256 (który jest zawsze) */
  checksums: ChecksumAlgo[];
  /** zapisz obok patcha plik z sumami (<patch>.sha256) do publikacji razem z patchem */
  writeChecksumFile: boolean;
  ignore: string;
  /** (1.6.0) patch tylko ze zmodyfikowanych plików – bez oryginału; ustawiane z trybu „Bez oryginału”, nie z opcji zaawansowanych */
  standalone?: boolean;
}

/** (1.14.0) Wynik stosowania pliku / folderu .hdiff bez patcha .xdp. */
export interface RawApplyResult {
  output: string;
  isDir: boolean;
  /** rodzaj delty (np. „HDIFFSF20 – pojedyncza skompresowana delta (-SD)”) */
  kind?: string;
  bytes: number;
  /** plik: suma SHA-256 wyniku */
  sha256?: string;
  /** folder: liczba odtworzonych plików */
  files?: number;
  /** folder plików .hdiff: statystyki */
  applied?: number;
  added?: number;
  skipped?: number;
  failed?: number;
  items?: { rel: string; status: string; size?: number; error?: string }[];
}

/** (1.14.0) Opis pliku .hdiff (hpatchz -info) albo folderu z plikami .hdiff. */
export interface HdiffInspect {
  kind: "file" | "folder";
  file: string;
  size: number;
  /** plik: HDiff13 | SHDiff | WinDiff | DirHDiff | VCDiff | BSDiff */
  type?: string;
  kindLabel?: string;
  /** delta całych folderów (HDIFF19) – oryginał i wynik to foldery */
  isDir?: boolean;
  compress?: string;
  checksum?: string;
  newSize?: number;
  oldSize?: number;
  fileCount?: number;
  /** folder: liczba plików .hdiff */
  count?: number;
  files?: { rel: string; size: number }[];
}

export interface BuildFileResult {
  rel: string;
  storePath: string;
  origRel?: string;
  status: "delta" | "added" | "identical" | "error";
  /** dla statusu „identical”: czy plik trafił do patcha */
  included?: boolean;
  targetSize?: number;
  patchSize?: number;
  error?: string;
}

export interface BuildResult {
  ok: boolean;
  message?: string;
  outFile?: string;
  patchSize?: number;
  counts?: { delta: number; added: number; identical: number; identicalIncluded: number };
  rootFolder?: string;
  keepLayout?: boolean;
  pair?: boolean;
  /** (1.13.0) silnik, którym policzono delty */
  engine?: Engine;
  /** (1.13.0) ścieżka surowych delt .hdiff (plik dla pary plików, folder dla folderów) – gdy zażądano */
  rawHdiff?: string;
  /** (1.15.0) klucz oryginału zapisany obok samych plików .hdiff (3. rodzaj patcha) */
  rawKey?: string;
  /** (1.14.0) wynik to SAME pliki .hdiff (bez .xdp): outFile = plik .hdiff albo folder <nazwa>-hdiff */
  rawOnly?: boolean;
  rawLayout?: "pair" | "files" | "dir";
  rawHdiffError?: string;
  /** samodzielny patcher .exe (jeśli zażądano i się udało) */
  exeFile?: string;
  exeError?: string;
  /** (1.10.0) patch zawiera opis oryginału (3. rodzaj) – bez zgodnego oryginału się nie uruchomi */
  locked?: boolean;
  original?: OriginalInfo;
  /** sumy kontrolne wynikowego pliku .xdp i (opcjonalnie) .exe – do podania odbiorcy */
  patchHashes?: Hashes;
  exeHashes?: Hashes;
  checksumFile?: string;
  checksumAlgos?: ChecksumAlgo[];
  files: BuildFileResult[];
  durationMs: number;
}

export interface PatchFileInfo {
  path: string;
  /** ścieżka w folderze zmodyfikowanym (format v3) */
  outPath?: string;
  type: "delta" | "add";
  identical?: boolean;
  targetSize: number;
  patchSize: number;
  sourceSize?: number;
}

export interface PatchInfo {
  name: string;
  description: string;
  createdAt: string;
  createdWith: string;
  xdelta?: string;
  /** (1.12.0) silnik delt użyty przy budowie patcha (brak = xdelta3) */
  engine?: Engine;
  engineLabel?: string;
  hdiffpatch?: string;
  /** false = to wydanie programu nie obsługuje silnika patcha (np. HDiff Folder Patcher + patch xdelta3) */
  engineSupported?: boolean;
  engineMessage?: string;
  patchSize: number;
  fileCount: number;
  deltaCount: number;
  addedCount: number;
  identicalCount: number;
  /** nazwa folderu głównego zapisana w patchu ('' = brak) */
  rootFolder: string;
  /** patch jest wbudowany w samodzielny .exe (czytany w miejscu, bez wypakowywania do %TEMP%) */
  embedded?: boolean;
  /** (1.10.0) patch z opisem oryginału (3. rodzaj „oryginał inny + zmodyfikowane pliki”; stary sposób: .exe XDPEXE03) – przed zastosowaniem program porówna wskazany oryginał z opisem */
  locked?: boolean;
  original?: OriginalInfo;
  /** patch pary plików (dwa pojedyncze pliki) */
  pair?: boolean;
  /** (1.6.0) czy do zastosowania patcha potrzebne są oryginalne pliki (patch ma delty xdelta) */
  requiresOriginal?: boolean;
  /** (1.6.0) patch „tylko ze zmodyfikowanych plików” / bez delt – oryginał nie jest potrzebny */
  standalone?: boolean;
  /** (1.6.0) opis wykrytych wymagań patcha */
  needsReason?: string;
  /** algorytmy sum zapisane w patchu */
  checksums?: ChecksumAlgo[];
  /** patch zawiera sumy wpisów – można sprawdzić integralność bez oryginałów */
  entryHashes?: boolean;
  version?: number;
  /** patch zawiera strukturę folderu zmodyfikowanego (format v3) */
  hasLayout?: boolean;
  /** foldery najwyższego poziomu tej struktury, np. ["exefs","romfs"] */
  layoutTop?: string[];
  targetTotal: number;
  files: PatchFileInfo[];
}

export type ApplyStatus = "exact" | "suffix" | "ambiguous" | "missing" | "add";

export interface ApplyRow {
  path: string;
  type: "delta" | "add";
  identical?: boolean;
  status: ApplyStatus;
  weak?: boolean;
  targetSize: number;
  patchSize: number;
  sourceSize?: number;
  rootRel?: string;
  rootSize?: number;
  sizeOk?: boolean;
  outRel?: string;
  /** ścieżka w strukturze folderu zmodyfikowanego (jeśli patch ją zawiera) */
  layoutRel?: string;
  candidates: string[];
}

export interface ApplyAnalysis {
  rows: ApplyRow[];
  counts: Record<ApplyStatus, number>;
  rootFolder?: string;
  /** (1.9.0) oryginałem był pojedynczy PLIK, nie folder */
  rootIsFile?: boolean;
  /** (1.10.0) wynik porównania oryginału z opisem w pliku wykonawczym (tylko dla patcha z weryfikacją oryginału) */
  originalCheck?: OriginalCheck;
  rootCount: number;
  offset: PrefixOffset | null;
}

export interface ApplyFileResult {
  path: string;
  status: "patched" | "added" | "already" | "missing" | "mismatch" | "error";
  error?: string;
  /** sumy zapisanego pliku (po weryfikacji z dysku) */
  hashes?: Hashes;
}

export interface ApplyResult {
  ok: boolean;
  mode: "folder" | "inplace";
  outDir: string;
  backupDir: string | null;
  /** pliki wynikowe wczytano z dysku i porównano ze wszystkimi sumami z patcha */
  verifiedWritten?: boolean;
  /** (1.9.0) oryginałem był pojedynczy plik */
  rootIsFile?: boolean;
  /** (1.10.0) wynik porównania oryginału z opisem w pliku wykonawczym (tylko dla patcha z weryfikacją oryginału) */
  originalCheck?: OriginalCheck;
  counts: { patched: number; added: number; already: number; missing: number; mismatch: number; failed: number };
  files: ApplyFileResult[];
  durationMs: number;
}

export interface ExeResult {
  outFile: string;
  size: number;
  stub: string;
  stubSize: number;
  patchSize: number;
}

export type LockMethod = "sha256" | "size";

/** (1.15.0) warunek uruchomienia patcha „Oryginał inny”: wszystkie pliki / wystarczy którykolwiek / co najmniej N */
export type LockRequire = "all" | "any" | "min";

/** (1.10.0) opis oryginału zapisany w pliku wykonawczym (bez listy plików). */
export interface OriginalInfo {
  method: LockMethod;
  methodLabel?: string;
  rootType: "folder" | "file" | "multi";
  rootName: string;
  /** (1.15.0) warunek uruchomienia: all / any / min / legacy (opis sprzed 1.15.0) */
  require?: string;
  requireText?: string;
  fileCount: number;
  totalSize: number;
}

export interface OriginalProblem {
  path: string;
  reason: "missing" | "size" | "hash" | "unknown";
  expectedSize?: number;
  foundSize?: number;
  detail: string;
}

/** (1.10.0) wynik porównania wskazanego oryginału z opisem zapisanym w pliku wykonawczym. */
export interface OriginalCheck {
  ok: boolean;
  method: LockMethod;
  methodLabel: string;
  total: number;
  checked: number;
  verified: number;
  problems: OriginalProblem[];
  problemCount: number;
  rootIsFile: boolean;
  message: string;
}

/**
 * (1.10.0) Zgodność wskazanego oryginału z patchem – pokazywana POD polem „Oryginał”.
 * kind: 'lock' = porównanie z opisem oryginału z patcha; 'delta' = sumy SHA-256 plików względem delt; 'none' = patch nie wymaga oryginału.
 */
export interface OriginalCompat {
  kind: "lock" | "delta" | "none";
  ok: boolean;
  state: "ok" | "bad" | "already" | "none" | "none-matched";
  message: string;
  total: number;
  checked: number;
  verified: number;
  already: number;
  wrong: number;
  missing: number;
  rootIsFile: boolean;
  method?: LockMethod;
  methodLabel?: string;
  problems: OriginalProblem[];
}

export interface VerifyPatchRow {
  path: string;
  entry: string;
  size: number;
  status: "ok" | "bad";
  error?: string;
  checks: { algo: string; ok: boolean }[];
}

export interface VerifyPatchResult {
  ok: boolean;
  checked: number;
  bad: number;
  legacy: number;
  embedded: boolean;
  rows: VerifyPatchRow[];
}

export interface PatchHashesResult {
  file: string;
  size: number;
  hashes: Hashes;
  payloadSize?: number;
  payloadHashes?: Hashes;
}

export interface ChecksumRow {
  path: string;
  rel: string;
  size: number;
  hashes: Hashes;
  error?: string;
}

export interface ChecksumComputeResult {
  rows: ChecksumRow[];
  totalBytes: number;
  algos: ChecksumAlgo[];
}

export interface ChecksumVerifyOne {
  valid: boolean;
  matched: boolean;
  algo: ChecksumAlgo | null;
  expected?: string;
  actual?: string;
  error?: string;
  hashes: Hashes;
  size: number;
}

export interface ChecksumListRow {
  rel: string;
  algo: ChecksumAlgo | null;
  expected: string;
  actual?: string;
  size: number;
  status: "ok" | "mismatch" | "missing" | "unknown";
  error?: string;
}

export interface ChecksumListResult {
  rows: ChecksumListRow[];
  counts: { ok: number; mismatch: number; missing: number; unknown: number };
  baseDir: string;
  ok: boolean;
}

export interface StubInfo {
  ok: boolean;
  path?: string;
  error?: string;
}

export interface XdeltaInfo {
  ok: boolean;
  path?: string;
  version?: string;
  error?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  /** (1.12.0) wydanie programu: full (xdelta3 + HDiffPatch) albo hdiff (tylko HDiffPatch) */
  flavor?: "full" | "hdiff";
  appName?: string;
  engines?: Engine[];
  defaultEngine?: Engine;
}

export interface EngineStatus {
  ok: boolean;
  /** (1.13.0) HDiffPatch jest właśnie pobierany */
  installing?: boolean;
  version?: string;
  error?: string;
  path?: string;
  diffPath?: string;
  patchPath?: string;
}

/** (1.12.0) Stan silników (kanał engine:info). Wydanie „hdiff” nie zawiera pola xdelta3. */
export interface EngineInfo {
  flavor: "full" | "hdiff";
  engines: Engine[];
  defaultEngine: Engine;
  xdelta3?: EngineStatus;
  hdiffpatch?: EngineStatus;
}

export interface Settings {
  buildOptions?: Partial<BuildOptions>;
  modDir?: string;
  origDir?: string;
  patchOut?: string;
  patchOutDir?: string;
  patchName?: string;
  applyRoot?: string;
  applyOut?: string;
  applyMode?: "folder" | "inplace";
  applyUseRootFolder?: boolean;
  applyUseLayout?: boolean;
  applyVerifyWritten?: boolean;
  checksumAlgos?: string[];
  patchFile?: string;
  buildMode?: BuildMode;
  theme?: "dark" | "light";
  [k: string]: unknown;
}

export interface Envelope<T> {
  ok: boolean;
  data?: T;
  error?: string;
  cancelled?: boolean;
}

export interface XdpRaw {
  isElectron: boolean;
  call: (channel: string, payload?: unknown) => Promise<Envelope<unknown>>;
  getPathForFile: (file: File) => string;
  on: (event: "job:progress" | "job:log", cb: (data: unknown) => void) => () => void;
}

declare global {
  interface Window {
    xdp?: XdpRaw;
  }
}
