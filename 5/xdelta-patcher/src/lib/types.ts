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
  rows: BuildRow[];
  counts: Record<BuildStatus, number>;
  identicalCount: number;
  modCount: number;
  origCount: number;
  offset: PrefixOffset | null;
}

export type Secondary = "default" | "none" | "lzma" | "djw" | "fgk";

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
  ignore: string;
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
  rootCount: number;
  offset: PrefixOffset | null;
}

export interface ApplyFileResult {
  path: string;
  status: "patched" | "added" | "already" | "missing" | "mismatch" | "error";
  error?: string;
}

export interface ApplyResult {
  ok: boolean;
  mode: "folder" | "inplace";
  outDir: string;
  backupDir: string | null;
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
  patchFile?: string;
  buildMode?: "folders" | "files";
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
