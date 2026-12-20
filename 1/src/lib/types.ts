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
  rows: BuildRow[];
  counts: Record<BuildStatus, number>;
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
  ignore: string;
}

export interface BuildFileResult {
  rel: string;
  storePath: string;
  origRel?: string;
  status: "delta" | "added" | "identical" | "error";
  targetSize?: number;
  patchSize?: number;
  error?: string;
}

export interface BuildResult {
  ok: boolean;
  message?: string;
  outFile?: string;
  patchSize?: number;
  counts?: { delta: number; added: number; identical: number };
  files: BuildFileResult[];
  durationMs: number;
}

export interface PatchFileInfo {
  path: string;
  type: "delta" | "add";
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
  targetTotal: number;
  files: PatchFileInfo[];
}

export type ApplyStatus = "exact" | "suffix" | "ambiguous" | "missing" | "add";

export interface ApplyRow {
  path: string;
  type: "delta" | "add";
  status: ApplyStatus;
  weak?: boolean;
  targetSize: number;
  patchSize: number;
  sourceSize?: number;
  rootRel?: string;
  rootSize?: number;
  sizeOk?: boolean;
  outRel?: string;
  candidates: string[];
}

export interface ApplyAnalysis {
  rows: ApplyRow[];
  counts: Record<ApplyStatus, number>;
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
  patchName?: string;
  applyRoot?: string;
  applyOut?: string;
  applyMode?: "folder" | "inplace";
  patchFile?: string;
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
