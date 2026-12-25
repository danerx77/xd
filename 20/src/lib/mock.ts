/**
 * Atrapa backendu używana TYLKO w przeglądarce (podgląd interfejsu bez Electrona).
 * W aplikacji desktopowej window.xdp jest dostarczane przez electron/preload.cjs.
 */
import versionFile from "../../VERSION?raw";
import type {
  ApplyAnalysis,
  OriginalCompat,
  ApplyResult,
  ApplyRow,
  BuildAnalysis,
  BuildResult,
  BuildRow,
  ChecksumAlgo,
  ChecksumListResult,
  ChecksumRow,
  Envelope,
  Hashes,
  LogEvent,
  PatchInfo,
  ProgressEvent,
  VerifyPatchResult,
  XdpRaw,
} from "./types";

/** Wydanie w podglądzie przeglądarkowym: ?flavor=hdiff albo localStorage (przełącznik w banerze). */
export const mockFlavor = (): "full" | "hdiff" => {
  try {
    const q = new URLSearchParams(window.location.search).get("flavor");
    if (q === "hdiff" || q === "full") return q;
    return window.localStorage.getItem("xdp-flavor") === "hdiff" ? "hdiff" : "full";
  } catch {
    return "full";
  }
};
const isHdiff = () => mockFlavor() === "hdiff";
let mockEngine: "xdelta3" | "hdiffpatch" = "xdelta3";
const engineName = () => (isHdiff() || mockEngine === "hdiffpatch" ? "HDiffPatch" : "xdelta3");

const progressL = new Set<(d: unknown) => void>();
const logL = new Set<(d: unknown) => void>();
let cancelled = false;
let pickCount = 0;

const emitP = (p: ProgressEvent) => progressL.forEach((f) => f(p));
const emitL = (level: LogEvent["level"], message: string) => logL.forEach((f) => f({ level, message, time: Date.now() }));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Deterministyczne „sumy” do podglądu w przeglądarce (nie są prawdziwymi skrótami). */
const fakeHex = (seed: string, len: number) => {
  let h = 2166136261;
  let out = "";
  let i = 0;
  while (out.length < len) {
    h ^= seed.charCodeAt(i % seed.length) + i;
    h = Math.imul(h, 16777619) >>> 0;
    out += h.toString(16).padStart(8, "0");
    i++;
  }
  return out.slice(0, len);
};
const HEX_LEN: Record<ChecksumAlgo, number> = { crc32: 8, md5: 32, sha1: 40, sha256: 64, sha512: 128 };
const fakeHashes = (seed: string, algos: ChecksumAlgo[]): Hashes => {
  const o: Hashes = {};
  for (const a of algos) o[a] = fakeHex(seed + a, HEX_LEN[a]);
  return o;
};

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

async function simulate(label: string, count: number, kind: "build" | "apply" | "verify" | "hash") {
  cancelled = false;
  const names = DEMO_FILES.map((f) => f[0]);
  emitL("info", engineName() === "HDiffPatch" ? "HDiffPatch hdiffz/hpatchz 5.1.3 (tryb demonstracyjny – przeglądarka)" : "xdelta3 3.3.0 (tryb demonstracyjny – przeglądarka)");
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
  createdWith: "XDelta Folder Patcher 1.12.0",
  version: 4,
  checksums: ["crc32", "md5", "sha1", "sha256"],
  entryHashes: true,
  embedded: true,
  locked: true,
  original: { method: "sha256", rootType: "folder", rootName: "MojaGra", fileCount: 6, totalSize: 96_000_000 },
  requiresOriginal: true,
  standalone: false,
  needsReason: "6 plik(ów) to delty xdelta – wymagają oryginalnych plików w folderze głównym (zgodnych sumą SHA-256)",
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

/** Wersja programu z pliku VERSION w korzeniu (package.json bywa nadpisany szablonem 0.0.0). */
const APP_VERSION = (/\d+\.\d+\.\d+/.exec(versionFile) || ["1.0.0"])[0];

async function handler(channel: string, p: Record<string, unknown> = {}): Promise<unknown> {
  switch (channel) {
    case "app:info":
      return isHdiff()
        ? { version: APP_VERSION, platform: "browser", flavor: "hdiff", appName: "HDiff Folder Patcher", engines: ["hdiffpatch"], defaultEngine: "hdiffpatch" }
        : { version: APP_VERSION, platform: "browser", flavor: "full", appName: "XDelta Folder Patcher", engines: ["xdelta3", "hdiffpatch"], defaultEngine: "xdelta3" };
    case "engine:info":
      return isHdiff()
        ? { flavor: "hdiff", engines: ["hdiffpatch"], defaultEngine: "hdiffpatch", hdiffpatch: { ok: true, version: "5.1.3 (demo)", diffPath: "bin/hdiffz.exe", patchPath: "bin/hpatchz.exe" } }
        : {
            flavor: "full",
            engines: ["xdelta3", "hdiffpatch"],
            defaultEngine: "xdelta3",
            xdelta3: { ok: true, version: "3.3.0 (demo)", path: "bin/xdelta3.exe" },
            hdiffpatch: { ok: true, version: "5.1.3 (demo)", diffPath: "bin/hdiffz.exe", patchPath: "bin/hpatchz.exe" },
          };
    case "engine:install":
      return handler("engine:info");
    case "hdiff:applyRaw":
      await sleep(500);
      return { output: String(p.output ?? ""), isDir: false, kind: "HDIFFSF20 – pojedyncza skompresowana delta (-SD)", bytes: 1048576, sha256: "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08" };
    case "hdiff:applyFolder":
      await sleep(600);
      return { output: String(p.output ?? ""), isDir: true, kind: "folder plików .hdiff", bytes: 4194304, files: 5, applied: 4, added: 1, skipped: 0, failed: 0, items: [] };
    case "hdiff:inspect": {
      const pth = String(p.path ?? "");
      if (!/\.hdiff$/i.test(pth)) return { kind: "folder", file: pth, size: 2097152, count: 4, files: [{ rel: "data/a.bin.hdiff", size: 4096 }, { rel: "data/b.bin.hdiff", size: 8192 }] };
      return { kind: "file", file: pth, size: 4096, type: "SHDiff", kindLabel: "HDIFFSF20 – pojedyncza skompresowana delta (-SD)", isDir: false, compress: "zstd", oldSize: 1048576, newSize: 1049000 };
    }
    case "dialog:openHdiff":
      return "C:\\Mody\\delta.hdiff";
    case "dialog:saveAny":
      return String(p.defaultPath ?? "C:\\Mody\\wynik.bin");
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
      return String(p.title ?? "").match(/orygina/i) ? "C:\\Dane\\oryginal.dat" : "C:\\Dane\\wynik.dat";
    case "dialog:saveExe":
      return "C:\\Patche\\MojaGra-patcher.exe";
    case "exe:stub":
      return { ok: true, path: "bin\\XdpLite.exe" };
    case "patch:makeExe":
      await sleep(400);
      return { outFile: String(p.outFile), size: 540_000 + 3_480_000, stub: "bin\\XdpLite.exe", stubSize: 540_000, patchSize: 3_480_000 };
    case "dialog:saveXdp":
      return "C:\\Patche\\Wypakowany.xdp";
    case "dialog:saveList":
      return "C:\\Patche\\sumy.sha256";
    case "dialog:openList":
      return "C:\\Patche\\MojaGra.sha256";
    case "patch:extract":
      await sleep(300);
      return { outFile: String(p.outFile), size: 3_480_000 };
    case "patch:verify": {
      await simulate("Sprawdzanie integralności patcha", 6, "verify");
      const out: VerifyPatchResult = {
        ok: true,
        checked: demoPatch.files.length,
        bad: 0,
        legacy: 0,
        embedded: false,
        rows: demoPatch.files.map((f) => ({ path: f.path, entry: f.type === "add" ? "a/000001.bin" : "d/000001.xdelta", size: f.patchSize, status: "ok" as const, checks: [{ algo: "crc32", ok: true }, { algo: "sha256", ok: true }] })),
      };
      return out;
    }
    case "patch:hashes":
      await sleep(300);
      return { file: String(p.patchFile), size: 3_480_000, hashes: fakeHashes(String(p.patchFile), ["crc32", "md5", "sha1", "sha256"]) };
    case "checksum:compute": {
      await simulate("Liczenie sum kontrolnych", 4, "hash");
      const algos = ((p.algos as ChecksumAlgo[] | undefined) ?? ["sha256"]) as ChecksumAlgo[];
      const paths = (p.paths as string[] | undefined) ?? [];
      const names = paths.length > 1 || /\.\w{2,4}$/.test(paths[0] ?? "") ? paths.map((x) => x.split(/[\\/]/).pop() ?? x) : ["MojaGra/data/maps/level1.bin", "MojaGra/data/maps/level2.bin", "MojaGra/readme.txt"];
      const rows: ChecksumRow[] = names.map((n, i) => ({ path: `C:\\${n}`, rel: n, size: 1_200_000 * (i + 1), hashes: fakeHashes(n, algos) }));
      return { rows, totalBytes: rows.reduce((a, r) => a + r.size, 0), algos };
    }
    case "checksum:verify": {
      await sleep(300);
      const exp = String(p.expected ?? "").trim().toLowerCase();
      const algo = (Object.keys(HEX_LEN) as ChecksumAlgo[]).find((a) => HEX_LEN[a] === exp.length) ?? null;
      const hashes = fakeHashes(String(p.file), ["crc32", "md5", "sha1", "sha256", "sha512"]);
      if (!algo) return { valid: false, matched: false, algo: null, error: "Nie rozpoznano sumy.", hashes, size: 1_200_000 };
      return { valid: true, matched: hashes[algo] === exp, algo, expected: exp, actual: hashes[algo], hashes, size: 1_200_000 };
    }
    case "checksum:verifyList": {
      await sleep(400);
      const rows: ChecksumListResult["rows"] = [
        { rel: "data/maps/level1.bin", algo: "sha256", expected: fakeHex("a", 64), actual: fakeHex("a", 64), size: 4_800_000, status: "ok" },
        { rel: "data/maps/level2.bin", algo: "sha256", expected: fakeHex("b", 64), actual: fakeHex("c", 64), size: 3_600_000, status: "mismatch" },
        { rel: "readme.txt", algo: "sha256", expected: fakeHex("d", 64), size: 0, status: "missing" },
      ];
      return { rows, counts: { ok: 1, mismatch: 1, missing: 1, unknown: 0 }, baseDir: "C:\\Gry\\MojaGra", ok: false } satisfies ChecksumListResult;
    }
    case "checksum:saveList":
      return { outFile: String(p.outFile), lines: ((p.rows as unknown[]) ?? []).length };
    case "dialog:savePatch":
      return "C:\\Patche\\MojaGra.xdp";
    case "fs:stat":
      return { exists: true, isDir: !/\.\w{2,4}$/i.test(String(p.path)), isFile: /\.\w{2,4}$/i.test(String(p.path)), size: 0 };
    case "shell:open":
    case "shell:show":
      return true;
    case "build:analyze": {
      await sleep(500);
      const solo = (p.options as { standalone?: boolean } | undefined)?.standalone === true;
      const rows = buildRows().map((r) => (solo ? { ...r, status: "new" as const, identical: false, origRel: undefined, origAbs: undefined, origSize: 0, storePath: r.rel } : r));
      const counts = { exact: 0, suffix: 0, ambiguous: 0, new: 0 };
      rows.forEach((r) => counts[r.status]++);
      const out: BuildAnalysis = {
        rows,
        counts,
        identicalCount: rows.filter((r) => r.identical).length,
        modCount: rows.length,
        origCount: solo ? 0 : 18432,
        standalone: solo,
        offset: solo ? null : { from: "MojeZmiany", to: "", n: 2 },
      };
      return out;
    }
    case "build:run": {
      mockEngine = (p.options as { engine?: "xdelta3" | "hdiffpatch" } | undefined)?.engine === "hdiffpatch" ? "hdiffpatch" : "xdelta3";
      await simulate(`Tworzenie delty (${engineName()})`, 8, "build");
      const withIdentical = (p.options as { includeIdentical?: boolean } | undefined)?.includeIdentical === true;
      const excluded = new Set((p.excluded as string[] | undefined) ?? []);
      const solo = (p.options as { standalone?: boolean } | undefined)?.standalone === true;
      const rowsAll = buildRows().filter((r) => !excluded.has(r.rel)).map((r) => (solo ? { ...r, status: "new" as const, identical: false } : r));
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
        ...((p.options as { output?: string } | undefined)?.output === "hdiff"
          ? (() => {
              // (1.15.0) same pliki .hdiff (bez .xdp) – także w rodzajach „bez oryginału” i „oryginał inny” (klucz w pliku .lock.json)
              const base = String(p.outFile ?? "C:\\Patche\\MojaGra.xdp").replace(/\.xdp$/i, "");
              const locked = (p.options as { makeLocked?: boolean }).makeLocked === true;
              return { rawOnly: true, outFile: `${base}-hdiff`, rawHdiff: `${base}-hdiff`, rawLayout: "files" as const, ...(locked ? { rawKey: `${base}-hdiff\\_original.lock.json` } : {}) };
            })()
          : {}),
        patchHashes: fakeHashes(String(p.outFile ?? "patch"), ["crc32", "md5", "sha1", "sha256"]),
        checksumFile: String(p.outFile ?? "C:\\\\Patche\\\\MojaGra.xdp").replace(/\.xdp$/i, "") + ".sha256",
        exeFile: (p.options as { makeExe?: boolean } | undefined)?.makeExe ? String(p.outFile ?? "").replace(/\.xdp$/i, "") + ".exe" : undefined,
        ...((p.options as { makeLocked?: boolean } | undefined)?.makeLocked
          ? {
              // 3. rodzaj patcha: tylko .xdp, opis oryginału w patchu
              exeFile: undefined,
              locked: true,
              original: (() => {
                const lo = p.options as { lockMethod?: "sha256" | "size"; lockPaths?: string[]; lockRequire?: "all" | "any" | "min" };
                const n = lo.lockPaths && lo.lockPaths.length > 1 ? lo.lockPaths.length : 12;
                const req = lo.lockRequire ?? "all";
                return {
                  method: lo.lockMethod ?? "sha256",
                  rootType: (lo.lockPaths && lo.lockPaths.length > 1 ? "multi" : "folder") as "multi" | "folder",
                  rootName: "Dowolny-oryginal",
                  require: req,
                  requireText: req === "any" ? `wystarczy którykolwiek z ${n} plików` : `wszystkie pliki (${n})`,
                  fileCount: n,
                  totalSize: 48_000_000,
                };
              })(),
            }
          : {}),
        counts: { delta: files.filter((f) => f.status === "delta").length, added: solo ? files.length : 1, identical: nIdent, identicalIncluded: withIdentical ? nIdent : 0 },
        rootFolder: (p.options as { includeRootFolder?: boolean } | undefined)?.includeRootFolder ? "Zmodyfikowane" : undefined,
        keepLayout: (p.options as { keepLayout?: boolean } | undefined)?.keepLayout !== false,
        files,
        durationMs: 4200,
      };
      return out;
    }
    case "apply:inspect":
      return isHdiff()
        ? {
            ...demoPatch,
            engine: "hdiffpatch",
            engineLabel: "HDiffPatch",
            hdiffpatch: "5.1.3",
            xdelta: undefined,
            engineSupported: true,
            createdWith: "HDiff Folder Patcher 1.12.0",
            version: 6,
            needsReason: "6 plik(ów) to delty HDiffPatch – wymagają oryginalnych plików w folderze głównym (zgodnych sumą SHA-256)",
          }
        : { ...demoPatch, engine: "xdelta3", engineLabel: "xdelta3", engineSupported: true };
    case "apply:verifyOriginal": {
      await sleep(600);
      const root = String(p.rootDir ?? "");
      const bad = /bad|zly|zły|inny/i.test(root);
      const isFile = /\.\w{2,4}$/i.test(root);
      const out: OriginalCompat = bad
        ? {
            kind: "lock",
            ok: false,
            state: "bad",
            message: "Wskazany oryginał nie jest zgodny z tym, do którego zbudowano patch (suma kontrolna SHA-256): 2 z 6 sprawdzanych wpisów nie pasuje.",
            total: 6,
            checked: 6,
            verified: 4,
            already: 0,
            wrong: 2,
            missing: 0,
            rootIsFile: false,
            method: "sha256",
            methodLabel: "suma kontrolna SHA-256",
            problems: [
              { path: "romfs/data/maps/level1.bin", reason: "hash", detail: "inna zawartość (suma SHA-256 się nie zgadza)" },
              { path: "exefs/main", reason: "size", detail: "inny rozmiar (jest 1024 B, powinno być 2048 B)" },
            ],
          }
        : {
            kind: "lock",
            ok: true,
            state: "ok",
            message: isFile ? "Oryginał zgodny – wskazany plik jest jednym z plików z opisu patcha (suma kontrolna SHA-256)." : "Oryginał zgodny – sprawdzono 6 z 6 plików (suma kontrolna SHA-256).",
            total: 6,
            checked: isFile ? 1 : 6,
            verified: isFile ? 1 : 6,
            already: 0,
            wrong: 0,
            missing: 0,
            rootIsFile: isFile,
            method: "sha256",
            methodLabel: "suma kontrolna SHA-256",
            problems: [],
          };
      return out;
    }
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
      const isFile = /\.\w{2,4}$/i.test(String(p.rootDir ?? ""));
      const out: ApplyAnalysis = {
        rows,
        counts,
        rootCount: isFile ? 1 : 18432,
        offset: null,
        rootFolder: demoPatch.rootFolder,
        rootIsFile: isFile,
        originalCheck: {
          ok: true,
          method: "sha256",
          methodLabel: "suma kontrolna SHA-256",
          total: 6,
          checked: isFile ? 1 : 6,
          verified: isFile ? 1 : 6,
          problems: [],
          problemCount: 0,
          rootIsFile: isFile,
          message: isFile
            ? "Oryginał zgodny – wskazany plik jest jednym z plików, do których zbudowano patch (suma kontrolna SHA-256)."
            : "Oryginał zgodny – sprawdzono 6 z 6 plików (suma kontrolna SHA-256).",
        },
      };
      return out;
    }
    case "apply:run": {
      await simulate(`Stosowanie delty (${engineName()})`, 7, "apply");
      const out: ApplyResult = {
        ok: true,
        mode: p.mode === "inplace" ? "inplace" : "folder",
        outDir: p.mode === "inplace" || p.useRootFolder === false
          ? String(p.outDir ?? p.rootDir ?? "C:\\Wyniki")
          : `${String(p.outDir ?? "C:\\Wyniki")}\\${demoPatch.rootFolder}`,
        backupDir: p.mode === "inplace" ? "C:\\Gry\\MojaGra\\_xdp_backup\\20260101-120000" : null,
        counts: { patched: 5, added: 1, already: 0, missing: 1, mismatch: 0, failed: 0 },
        verifiedWritten: p.verifyWritten !== false,
        files: demoPatch.files.map((f) => ({ path: f.path, status: f.type === "add" ? ("added" as const) : ("patched" as const), hashes: fakeHashes(f.path, ["crc32", "md5", "sha1", "sha256"]) })),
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
