/**
 * Atrapa backendu używana TYLKO w przeglądarce (podgląd interfejsu bez Electrona).
 * W aplikacji desktopowej window.xdp jest dostarczane przez electron/preload.cjs.
 */
import type {
  ApplyAnalysis,
  ApplyResult,
  ApplyRow,
  BuildAnalysis,
  BuildResult,
  BuildRow,
  Envelope,
  LogEvent,
  PatchInfo,
  ProgressEvent,
  XdpRaw,
} from "./types";

const progressL = new Set<(d: unknown) => void>();
const logL = new Set<(d: unknown) => void>();
let cancelled = false;
let pickCount = 0;

const emitP = (p: ProgressEvent) => progressL.forEach((f) => f(p));
const emitL = (level: LogEvent["level"], message: string) => logL.forEach((f) => f({ level, message, time: Date.now() }));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const DEMO_FILES: [string, number, BuildRow["status"]][] = [
  ["data/maps/level1.bin", 48_200_000, "exact"],
  ["data/maps/level2.bin", 36_900_000, "exact"],
  ["data/textures/hero.dds", 8_400_000, "exact"],
  ["data/scripts/main.lua", 24_100, "suffix"],
  ["data/audio/theme.ogg", 12_700_000, "suffix"],
  ["config/settings.ini", 1_820, "ambiguous"],
  ["data/localization/pl.json", 210_000, "exact"],
  ["data/mods/new_quest.dat", 640_000, "new"],
];

const buildRows = (): BuildRow[] =>
  DEMO_FILES.map(([rel, size, status]) => ({
    rel: status === "suffix" ? `MojeZmiany/${rel}` : rel,
    size,
    status,
    weak: rel.includes("settings"),
    identical: rel.endsWith("settings.ini") || rel.endsWith("pl.json"),
    origRel: status === "new" ? undefined : rel,
    origSize: status === "new" ? undefined : Math.round(size * 0.98),
    storePath: rel,
    candidates: status === "ambiguous" ? [rel, `backup/${rel}`] : [],
  }));

async function simulate(label: string, count: number, kind: "build" | "apply") {
  cancelled = false;
  const names = DEMO_FILES.map((f) => f[0]);
  emitL("info", "xdelta3 3.3.0 (tryb demonstracyjny – przeglądarka)");
  for (let i = 0; i < count; i++) {
    const name = names[i % names.length];
    for (let s = 0; s <= 4; s++) {
      if (cancelled) throw Object.assign(new Error("Operacja została anulowana"), { cancelled: true });
      emitP({
        stage: kind,
        label,
        file: name,
        fileIndex: i,
        fileCount: count,
        fileFrac: s / 4,
        overall: (i + s / 4) / count,
      });
      await sleep(110);
    }
    emitL("info", `${kind === "build" ? "Δ" : "✓"} ${name}`);
  }
  emitP({ stage: "done", label: "Gotowe", overall: 1 });
}

const demoPatch: PatchInfo = {
  name: "Poprawka-PL-v1.2",
  description: "Tłumaczenie i poprawki map (przykład demonstracyjny).",
  createdAt: new Date().toISOString(),
  createdWith: "XDelta Folder Patcher 1.3.0",
  xdelta: "3.3.0",
  patchSize: 3_480_000,
  fileCount: 7,
  deltaCount: 6,
  addedCount: 1,
  identicalCount: 0,
  rootFolder: "MojaGra-PL",
  hasLayout: true,
  layoutTop: ["exefs", "romfs"],
  targetTotal: 107_000_000,
  files: DEMO_FILES.filter((f) => f[2] !== "ambiguous").map(([path, size, st]) => ({
    path,
    outPath: `romfs/${path}`,
    type: st === "new" ? "add" : "delta",
    targetSize: size,
    patchSize: Math.round(size * 0.03),
    sourceSize: st === "new" ? undefined : Math.round(size * 0.98),
  })),
};

async function handler(channel: string, p: Record<string, unknown> = {}): Promise<unknown> {
  switch (channel) {
    case "app:info":
      return { version: "1.4.0", platform: "browser" };
    case "xdelta:info":
      return { ok: true, version: "3.3.0 (demo)", path: "bin/xdelta3.exe" };
    case "settings:get":
      return {};
    case "settings:set":
      return p;
    case "dialog:folder": {
      pickCount++;
      const t = String(p.title ?? "");
      if (/zmodyf/i.test(t)) return "C:\\Mody\\MojaGra\\Zmodyfikowane";
      if (/orygina|główn/i.test(t)) return "C:\\Gry\\MojaGra";
      return `C:\\Wyniki\\MojaGra-patched-${pickCount}`;
    }
    case "dialog:openPatch":
      return "C:\\Patche\\Poprawka-PL-v1.2.xdp";
    case "dialog:file":
      return String(p.title ?? "").match(/orygina/i) ? "C:\\Dane\\1.txt" : "C:\\Dane\\1.jpg";
    case "dialog:saveExe":
      return "C:\\Patche\\MojaGra-patcher.exe";
    case "exe:stub":
      return { ok: true, path: "bin\\XdpLite.exe" };
    case "patch:makeExe":
      await sleep(400);
      return { outFile: String(p.outFile), size: 540_000 + 3_480_000, stub: "bin\\XdpLite.exe", stubSize: 540_000, patchSize: 3_480_000 };
    case "dialog:savePatch":
      return "C:\\Patche\\MojaGra.xdp";
    case "fs:stat":
      return { exists: true, isDir: !/\.\w{2,4}$/i.test(String(p.path)), isFile: /\.\w{2,4}$/i.test(String(p.path)), size: 0 };
    case "shell:open":
    case "shell:show":
      return true;
    case "build:analyze": {
      await sleep(500);
      const rows = buildRows();
      const counts = { exact: 0, suffix: 0, ambiguous: 0, new: 0 };
      rows.forEach((r) => counts[r.status]++);
      const out: BuildAnalysis = {
        rows,
        counts,
        identicalCount: rows.filter((r) => r.identical).length,
        modCount: rows.length,
        origCount: 18432,
        offset: { from: "MojeZmiany", to: "", n: 2 },
      };
      return out;
    }
    case "build:run": {
      await simulate("Tworzenie delty (xdelta3)", 8, "build");
      const withIdentical = (p.options as { includeIdentical?: boolean } | undefined)?.includeIdentical === true;
      const excluded = new Set((p.excluded as string[] | undefined) ?? []);
      const rowsAll = buildRows().filter((r) => !excluded.has(r.rel));
      const files: BuildResult["files"] = rowsAll.map((r) => r.identical
        ? {
            rel: r.rel,
            storePath: r.storePath,
            origRel: r.origRel,
            status: "identical" as const,
            included: withIdentical,
            targetSize: r.size,
            patchSize: withIdentical ? r.size : 0,
          }
        : {
        rel: r.rel,
        storePath: r.storePath,
        origRel: r.origRel,
        status: (r.status === "new" ? "added" : "delta") as "added" | "delta",
        targetSize: r.size,
        patchSize: r.status === "new" ? r.size : Math.round(r.size * 0.03),
      });
      const nIdent = files.filter((f) => f.status === "identical").length;
      const out: BuildResult = {
        ok: true,
        outFile: String(p.outFile ?? "C:\\Patche\\MojaGra.xdp"),
        patchSize: 3_480_000,
        exeFile: (p.options as { makeExe?: boolean } | undefined)?.makeExe ? String(p.outFile ?? "").replace(/\.xdp$/i, "") + ".exe" : undefined,
        counts: { delta: files.filter((f) => f.status === "delta").length, added: 1, identical: nIdent, identicalIncluded: withIdentical ? nIdent : 0 },
        rootFolder: (p.options as { includeRootFolder?: boolean } | undefined)?.includeRootFolder ? "Zmodyfikowane" : undefined,
        keepLayout: (p.options as { keepLayout?: boolean } | undefined)?.keepLayout !== false,
        files,
        durationMs: 4200,
      };
      return out;
    }
    case "apply:inspect":
      return demoPatch;
    case "apply:analyze": {
      await sleep(500);
      const rows: ApplyRow[] = demoPatch.files.map((f, i) => ({
        path: f.path,
        type: f.type,
        status: f.type === "add" ? "add" : i === 3 ? "suffix" : i === 4 ? "missing" : "exact",
        targetSize: f.targetSize,
        patchSize: f.patchSize,
        sourceSize: f.sourceSize,
        rootRel: f.type === "add" || i === 4 ? undefined : f.path,
        rootSize: f.sourceSize,
        sizeOk: true,
        outRel: f.path,
        layoutRel: f.outPath,
        candidates: [],
        weak: false,
      }));
      const counts = { exact: 0, suffix: 0, ambiguous: 0, missing: 0, add: 0 };
      rows.forEach((r) => counts[r.status]++);
      const out: ApplyAnalysis = { rows, counts, rootCount: 18432, offset: null, rootFolder: demoPatch.rootFolder };
      return out;
    }
    case "apply:run": {
      await simulate("Stosowanie delty (xdelta3)", 7, "apply");
      const out: ApplyResult = {
        ok: true,
        mode: p.mode === "inplace" ? "inplace" : "folder",
        outDir: p.mode === "inplace" || p.useRootFolder === false
          ? String(p.outDir ?? p.rootDir ?? "C:\\Wyniki")
          : `${String(p.outDir ?? "C:\\Wyniki")}\\${demoPatch.rootFolder}`,
        backupDir: p.mode === "inplace" ? "C:\\Gry\\MojaGra\\_xdp_backup\\20260101-120000" : null,
        counts: { patched: 5, added: 1, already: 0, missing: 1, mismatch: 0, failed: 0 },
        files: demoPatch.files.map((f) => ({ path: f.path, status: f.type === "add" ? ("added" as const) : ("patched" as const) })),
        durationMs: 3900,
      };
      return out;
    }
    case "job:cancel":
      cancelled = true;
      return true;
    default:
      throw new Error(`mock: nieznany kanał ${channel}`);
  }
}

export const mockXdp: XdpRaw = {
  isElectron: false,
  getPathForFile: (f) => `C:\\Upuszczone\\${f.name}`,
  call: async (channel, payload) => {
    try {
      const data = await handler(channel, (payload ?? {}) as Record<string, unknown>);
      return { ok: true, data } as Envelope<unknown>;
    } catch (e) {
      const err = e as Error & { cancelled?: boolean };
      return { ok: false, error: err.message, cancelled: !!err.cancelled };
    }
  },
  on: (event, cb) => {
    const set = event === "job:progress" ? progressL : logL;
    set.add(cb);
    return () => set.delete(cb);
  },
};
