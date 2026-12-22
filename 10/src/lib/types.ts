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

export type Secondary = "default" | "none" | "lzma" | "djw" | "fgk";

/** Tryb budowy: foldery (delty), para plików albo „bez oryginału” (tylko zmodyfikowane pliki, pełne kopie). */
export type BuildMode = "folders" | "files" | "solo";

export interface BuildOptions {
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
  /** dodatkowo utwórz samodzielny patcher .exe (Lite + wbudowany patch) */
  makeExe: boolean;
  /** (1.8.0) 3. rodzaj patcha: twórz KLUCZ .exe – plik wykonawczy bez danych patcha (tylko wskazanie .xdp obok) */
  makeKey?: boolean;
  /** dodatkowe sumy zapisywane w patchu obok SHA-256 (który jest zawsze) */
  checksums: ChecksumAlgo[];
  /** zapisz obok patcha plik z sumami (<patch>.sha256) do publikacji razem z patchem */
  writeChecksumFile: boolean;
  ignore: string;
  /** (1.6.0) patch tylko ze zmodyfikowanych plików – bez oryginału; ustawiane z trybu „Bez oryginału”, nie z opcji zaawansowanych */
  standalone?: boolean;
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
  /** samodzielny patcher .exe (jeśli zażądano i się udało) */
  exeFile?: string;
  exeError?: string;
  /** (1.8.0) klucz uruchomienia patcha .exe – bez danych patcha, tylko wskazanie pliku .xdp obok */
  keyFile?: string;
  keyError?: string;
  /** sumy kontrolne wynikowego pliku .xdp i (opcjonalnie) .exe – do podania odbiorcy */
  patchHashes?: Hashes;
  exeHashes?: Hashes;
  /** sumy klucza .exe (3. rodzaj patcha) */
  keyHashes?: Hashes;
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
  xdelta: string;
  patchSize: number;
  fileCount: number;
  deltaCount: number;
  addedCount: number;
  identicalCount: number;
  /** nazwa folderu głównego zapisana w patchu ('' = brak) */
  rootFolder: string;
  /** patch jest wbudowany w samodzielny .exe (czytany w miejscu, bez wypakowywania do %TEMP%) */
  embedded?: boolean;
  /** (1.8.0) patch otwarty przez KLUCZ .exe – sam klucz nie zawiera żadnych danych patcha */
  key?: KeyInfo;
  /** patch pary plików (np. 1.txt → 1.jpg) */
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

/** (1.8.0) informacje o kluczu .exe, przez który otwarto patch. */
export interface KeyInfo {
  /** ścieżka pliku-klucza */
  exe: string;
  /** plik .xdp wskazany przez klucz (ten sam folder) */
  patch: string;
  /** nazwa pliku .xdp zapisana w kluczu */
  name: string;
  /** true, gdy .xdp znaleziono „po nazwie jedynego pliku .xdp w folderze” zamiast dokładnie po nazwie z klucza */
  fallback?: boolean;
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
  /** (1.8.0) patch sprawdzony przez klucz .exe */
  key?: KeyInfo;
  rows: VerifyPatchRow[];
}

export interface PatchHashesResult {
  file: string;
  size: number;
  hashes: Hashes;
  payloadSize?: number;
  payloadHashes?: Hashes;
  /** (1.8.0) dla klucza .exe: wskazany plik .xdp (nazwa, rozmiar, SHA-256 z opisu klucza) */
  key?: { patch: string; patchSize: number; patchSha256: string } | true;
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
