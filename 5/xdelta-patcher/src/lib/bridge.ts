import { mockXdp } from "./mock";
import type {
  AppInfo,
  ApplyAnalysis,
  ApplyResult,
  BuildAnalysis,
  BuildOptions,
  BuildResult,
  ExeResult,
  LogEvent,
  PatchInfo,
  ProgressEvent,
  Settings,
  StubInfo,
  XdeltaInfo,
} from "./types";

const raw = window.xdp ?? mockXdp;

export class BridgeError extends Error {
  cancelled: boolean;
  constructor(message: string, cancelled = false) {
    super(message);
    this.cancelled = cancelled;
  }
}

async function call<T>(channel: string, payload?: unknown): Promise<T> {
  const r = await raw.call(channel, payload);
  if (!r.ok) throw new BridgeError(r.error ?? "Nieznany błąd", !!r.cancelled);
  return r.data as T;
}

export interface PathStat {
  exists: boolean;
  isDir: boolean;
  isFile: boolean;
  size: number;
}

export interface BuildReq {
  modifiedDir: string;
  originalDir: string;
  options: BuildOptions;
}

export interface ApplyReq {
  patchFile: string;
  rootDir: string;
  options?: { allowSuffix?: boolean };
}

export const bridge = {
  isElectron: raw.isElectron,
  appInfo: () => call<AppInfo>("app:info"),
  xdeltaInfo: () => call<XdeltaInfo>("xdelta:info"),
  getSettings: () => call<Settings>("settings:get"),
  setSettings: (s: Settings) => call<Settings>("settings:set", s),
  pickFolder: (title: string, defaultPath?: string, createOk = false) =>
    call<string | null>("dialog:folder", { title, defaultPath, createOk }),
  pickPatch: (defaultPath?: string) => call<string | null>("dialog:openPatch", { defaultPath }),
  pickFile: (title: string, defaultPath?: string) => call<string | null>("dialog:file", { title, defaultPath }),
  pickSaveExe: (defaultPath?: string) => call<string | null>("dialog:saveExe", { defaultPath }),
  stubInfo: () => call<StubInfo>("exe:stub"),
  makeExe: (patchFile: string, outFile: string) => call<ExeResult>("patch:makeExe", { patchFile, outFile }),
  pickSavePatch: (defaultPath?: string) => call<string | null>("dialog:savePatch", { defaultPath }),
  stat: (path: string) => call<PathStat>("fs:stat", { path }),
  getPathForFile: (f: File) => raw.getPathForFile(f),
  openPath: (path: string) => call<boolean>("shell:open", { path }),
  showItem: (path: string) => call<boolean>("shell:show", { path }),
  buildAnalyze: (req: BuildReq) => call<BuildAnalysis>("build:analyze", req),
  buildRun: (req: BuildReq & { outFile: string; name: string; description: string; excluded: string[] }) =>
    call<BuildResult>("build:run", req),
  applyInspect: (patchFile: string) => call<PatchInfo>("apply:inspect", { patchFile }),
  applyAnalyze: (req: ApplyReq) => call<ApplyAnalysis>("apply:analyze", req),
  applyRun: (
    req: ApplyReq & {
      mode: "folder" | "inplace";
      outDir?: string;
      backup: boolean;
      force: boolean;
      useRootFolder: boolean;
      useLayout: boolean;
    }
  ) => call<ApplyResult>("apply:run", req),
  cancel: () => call<boolean>("job:cancel"),
  onProgress: (cb: (p: ProgressEvent) => void) => raw.on("job:progress", (d) => cb(d as ProgressEvent)),
  onLog: (cb: (l: LogEvent) => void) => raw.on("job:log", (d) => cb(d as LogEvent)),
};
