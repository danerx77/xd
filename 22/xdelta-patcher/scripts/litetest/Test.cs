// Konsolowy test silnika Lite (bez WinForms): args = patch root out folder|inplace
using System;
namespace XdpLite
{
    static class TestMain
    {
        static int Main(string[] a)
        {
            // tryb --selfcheck <exe-z-patchem-od-Node> <oczekiwany.xdp> <wynik.exe>: stopka .exe zgodna z electron/core/exe.cjs
            if (a.Length > 0 && a[0] == "--selfcheck")
            {
                long stubLen, payloadLen;
                if (!Engine.ReadFooter(a[1], out stubLen, out payloadLen)) { Console.WriteLine("SELFCHECK brak stopki"); return 1; }
                string tmp = a[3] + ".extracted";
                Engine.ExtractPayload(a[1], tmp);
                byte[] x = System.IO.File.ReadAllBytes(tmp), y = System.IO.File.ReadAllBytes(a[2]);
                if (x.Length != y.Length || payloadLen != y.Length) { Console.WriteLine("SELFCHECK rozmiar patcha"); return 1; }
                for (int i = 0; i < x.Length; i++) if (x[i] != y[i]) { Console.WriteLine("SELFCHECK bajt " + i); return 1; }
                Engine.MakeSelfExtractor(a[2], a[3]);
                long s2, p2;
                if (!Engine.ReadFooter(a[3], out s2, out p2) || p2 != y.Length) { Console.WriteLine("SELFCHECK wlasny exe"); return 1; }
                Console.WriteLine("SELFCHECK ok stub=" + stubLen + " payload=" + payloadLen);
                return 0;
            }
            // tryb --lockcheck <exe-z-opisem-oryginalu-od-Node> <oczekiwany.xdp> <wynik.exe>: opis oryginalu (XDPEXE03) zgodny z electron/core/exe.cjs
            if (a.Length > 0 && a[0] == "--lockcheck")
            {
                long stubLen, payloadLen, lockLen;
                if (!Engine.ReadFooterEx(a[1], out stubLen, out payloadLen, out lockLen) || lockLen <= 0) { Console.WriteLine("LOCKCHECK brak opisu oryginalu"); return 1; }
                OriginalLock lk = Engine.ReadLock(a[1]);
                if (lk == null || lk.Files.Count == 0) { Console.WriteLine("LOCKCHECK pusty opis"); return 1; }
                Engine.MakeSelfExtractor(a[2], a[3], lk); // Lite zapisuje WLASNY plik wykonawczy z tym samym opisem – Node musi go przeczytac
                long s2, p2, l2;
                if (!Engine.ReadFooterEx(a[3], out s2, out p2, out l2) || l2 <= 0 || p2 != new System.IO.FileInfo(a[2]).Length) { Console.WriteLine("LOCKCHECK wlasny exe"); return 1; }
                Console.WriteLine("LOCKCHECK ok files=" + lk.Files.Count + " method=" + lk.Method + " rootType=" + lk.RootType + " payload=" + payloadLen + " lock=" + lockLen);
                return 0;
            }
            Engine e = new Engine();
            e.Log = delegate(string l, string m) { Console.WriteLine("[" + l + "] " + m); };
            e.Progress = delegate(double v, string s) { };
            // tryb --verify <patch|exe>: integralność patcha bez oryginałów
            if (a.Length > 0 && a[0] == "--verify")
            {
                int chk, legacy;
                int bad = e.VerifyPatch(a[1], out chk, out legacy);
                Console.WriteLine("VERIFY checked=" + chk + " bad=" + bad + " legacy=" + legacy);
                return bad;
            }
            // tryb --raw-auto <oryginal|-> <delta .hdiff | folder .hdiff> <folder wyjsciowy>: surowa delta HDiffPatch w GLOWNYM oknie (1.14.1) – Engine.ApplyRawHdiffAuto
            if (a.Length > 0 && a[0] == "--raw-auto")
            {
                Console.WriteLine("ISRAW " + Engine.IsRawHdiffPath(a[2]));
                string res = e.ApplyRawHdiffAuto(a[1] == "-" ? "" : a[1], a[2], a[3]);
                Console.WriteLine("RAWAUTO " + res.Replace("\r\n", " | "));
                return 0;
            }
            // tryb --lock-check <patch|delta .hdiff> <oryginal>: zgodnosc oryginalu z kluczem (1.15.0) – CheckOriginalCompat (.xdp i surowe .hdiff z kluczem)
            if (a.Length > 0 && a[0] == "--lock-check")
            {
                OriginalCheck oc = e.CheckOriginalCompat(a[1], a[2]);
                Console.WriteLine("LOCKCHECK2 kind=" + oc.Kind + " ok=" + oc.Ok + " verified=" + oc.Verified + "/" + oc.Total + " :: " + oc.Message.Replace("\n", " | "));
                return oc.Ok ? 0 : 3;
            }
            // tryb --needs <patch|exe>: czy patch wymaga oryginału (wykrywanie z typów wpisów)
            if (a.Length > 0 && a[0] == "--needs")
            {
                PatchManifest pm = Engine.ReadManifest(a[1]);
                Console.WriteLine("NEEDS original=" + Engine.NeedsOriginal(pm) + " standalone=" + pm.Standalone + " files=" + pm.Files.Count + " :: " + Engine.NeedsText(pm));
                return 0;
            }
            // tryb --hash <plik> <algorytmy,po,przecinku>: sumy pliku (porównanie z Node)
            if (a.Length > 0 && a[0] == "--hash")
            {
                System.Collections.Generic.Dictionary<string, string> h = e.FileHashes(a[1], a[2].Split(','), null);
                foreach (System.Collections.Generic.KeyValuePair<string, string> kv in h) Console.WriteLine("HASH " + kv.Key + " " + kv.Value);
                return 0;
            }
#if !APPLY_ONLY
            // tryb --build-solo <zmodyfikowane> <wynik.xdp> [exe]: patch tylko ze zmodyfikowanych plików (bez oryginału)
            if (a.Length > 0 && a[0] == "--build-solo")
            {
                Engine.BuildOptions so = new Engine.BuildOptions();
                so.ModPath = a[1]; so.OutFile = a[2]; so.Standalone = true; so.IncludeRootFolder = true;
                so.MakeExe = a.Length > 3 && a[3] == "exe";
                Engine.BuildResult sr = e.Build(so);
                Console.WriteLine("BUILT-SOLO delta=" + sr.Delta + " added=" + sr.Added + " standalone=" + sr.Standalone + " size=" + sr.PatchSize);
                return 0;
            }
            // tryb --build-locked <zmodyfikowane> <oryginal> <wynik.xdp> [sha256|size]: plik wykonawczy z opisem oryginalu (3. rodzaj patcha)
            if (a.Length > 0 && a[0] == "--build-locked")
            {
                Engine.BuildOptions lo = new Engine.BuildOptions();
                lo.ModPath = a[1]; lo.OrigPath = a[2]; lo.OutFile = a[3];
                lo.MakeLocked = true; lo.LockMethod = a.Length > 4 ? a[4] : "sha256";
                lo.IncludeRootFolder = true;
                Engine.BuildResult lr = e.Build(lo);
                Console.WriteLine("BUILT-LOCKED locked=" + lr.Locked + " files=" + lr.LockCount + " method=" + lr.LockMethod + " exe=" + lr.ExeFile + " err=" + lr.ExeError);
                return 0;
            }
            // tryb --build-kind <solo|locked|delta> <xdp|both|hdiff> <all|any> <zmodyfikowane> <wynik.xdp> [oryginal1 oryginal2 ...]: rodzaje patcha x format wyniku (1.15.0)
            if (a.Length > 0 && a[0] == "--build-kind")
            {
                Engine.BuildOptions ko = new Engine.BuildOptions();
                string kind = a[1];
                ko.OutputFormat = a[2];
                ko.RawHdiff = a[2] == "both";
                ko.DeltaEngine = a[2] == "xdp" ? "xdelta3" : "hdiffpatch";
                ko.LockRequire = a[3];
                ko.ModPath = a[4]; ko.OutFile = a[5];
                ko.IncludeRootFolder = true;
                System.Collections.Generic.List<string> origs = new System.Collections.Generic.List<string>();
                for (int i = 6; i < a.Length; i++) origs.Add(a[i]);
                if (kind == "solo") ko.Standalone = true;
                else if (kind == "locked") { ko.MakeLocked = true; ko.OrigPaths = origs; ko.OrigPath = origs[0]; }
                else ko.OrigPath = origs[0];
                Engine.BuildResult kr = e.Build(ko);
                Console.WriteLine("BUILT-KIND rawOnly=" + kr.RawOnly + " locked=" + kr.Locked + " lockFiles=" + kr.LockCount + " require=" + kr.LockRequireText + " delta=" + kr.Delta + " added=" + kr.Added + " out=" + kr.OutFile + " sidecar=" + (kr.LockSidecar ?? "-") + " raw=" + (kr.RawHdiffPath ?? "-"));
                return 0;
            }
            // tryb --build-comp <zmodyfikowane> <oryginal> <wynik.xdp> <poziom 0-9> <default|lzma|djw|fgk|none> [solo]: kompresja patcha (1.11.0)
            if (a.Length > 0 && a[0] == "--build-comp")
            {
                Engine.BuildOptions co = new Engine.BuildOptions();
                co.ModPath = a[1]; co.OrigPath = a[2]; co.OutFile = a[3];
                co.Level = int.Parse(a[4]); co.Secondary = a[5];
                co.IncludeRootFolder = true;
                if (a.Length > 6 && a[6] == "solo") { co.Standalone = true; co.OrigPath = null; }
                Engine.BuildResult cr = e.Build(co);
                Console.WriteLine("BUILT-COMP delta=" + cr.Delta + " added=" + cr.Added + " size=" + cr.PatchSize);
                return 0;
            }
            // tryb --build-engine <zmodyfikowane> <oryginal> <wynik.xdp> <xdelta3|hdiffpatch> [raw]: wybór silnika w oknie „Buduj patch” (1.13.0)
            if (a.Length > 0 && a[0] == "--build-engine")
            {
                Engine.BuildOptions eo = new Engine.BuildOptions();
                eo.ModPath = a[1]; eo.OrigPath = a[2]; eo.OutFile = a[3];
                eo.DeltaEngine = a[4];
                eo.RawHdiff = a.Length > 5 && a[5] == "raw";
                eo.IncludeRootFolder = true;
                Engine.BuildResult er = e.Build(eo);
                Console.WriteLine("BUILT-ENGINE engine=" + er.Engine + " delta=" + er.Delta + " added=" + er.Added + " raw=" + (er.RawHdiffPath ?? "-"));
                return 0;
            }
            // tryb --build <zmodyfikowane> <oryginal> <wynik.xdp> [exe]: budowa patcha silnikiem Lite
            if (a.Length > 0 && a[0] == "--build")
            {
                Engine.BuildOptions bo = new Engine.BuildOptions();
                bo.ModPath = a[1]; bo.OrigPath = a[2]; bo.OutFile = a[3];
                bo.MakeExe = a.Length > 4 && a[4] == "exe";
                bo.IncludeIdentical = a.Length > 5 && a[5] == "identical";
                bo.IncludeRootFolder = true;
                Engine.BuildResult br = e.Build(bo);
                Console.WriteLine("BUILT delta=" + br.Delta + " added=" + br.Added + " identical=" + br.Identical + " included=" + br.IdenticalIncluded + " pair=" + br.Pair + " sha256=" + br.PatchHashes["sha256"] + (br.ExeFile != null ? " exe=" + br.ExeFile : ""));
                return 0;
            }
#endif
            ApplyOptions o = new ApplyOptions();
            o.PatchFile = a[0]; o.RootDir = a[1] == "-" ? "" : a[1]; o.OutDir = a[2];
            o.InPlace = a[3] == "inplace"; o.Backup = true; o.UseRootFolder = true; o.UseLayout = true;
            string d, b;
            ApplyCounts c;
            try { c = e.Apply(o, out d, out b); }
            catch (Exception ex) { Console.WriteLine("ERROR " + ex.Message.Replace("\n", " | ")); return 2; }
            Console.WriteLine("COUNTS patched=" + c.Patched + " added=" + c.Added + " already=" + c.Already + " missing=" + c.Missing + " mismatch=" + c.Mismatch + " failed=" + c.Failed + " dest=" + d + " backup=" + b);
            return c.Failed;
        }
    }
}
