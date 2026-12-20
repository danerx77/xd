// XDelta Patcher Lite – minimalistyczny program (WinForms, .NET Framework 4.x) wyłącznie do STOSOWANIA patchy .xdp.
// Kompilowany zwykłym csc.exe z Windowsa (build-lite.bat albo build.bat → opcja 2; Node.js NIE jest potrzebny). xdelta3.exe jest wbudowany jako zasób.
// Logika (format .xdp, dopasowanie po strukturze folderów, SHA-256) jest zgodna z electron/core/*.cjs.
// UWAGA: kod pisany w C# 5 (kompilator z .NET Framework) – bez interpolacji $"", operatora ?. itp.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace XdpLite
{
    // ───────────────────────────── model patcha ─────────────────────────────

    class PatchEntry
    {
        public string Path = "";
        public string OutPath = "";   // (v3) ścieżka w folderze zmodyfikowanym, np. romfs/bin/x.arc
        public string Type = "delta"; // delta | add
        public bool Identical;
        public string Entry = "";
        public long SourceSize;
        public string SourceSha = "";
        public long TargetSize;
        public string TargetSha = "";
        public long PatchSize;
    }

    class PatchManifest
    {
        public string Name = "";
        public string Description = "";
        public int Version = 1;
        public string RootFolder = "";
        public bool HasLayout;        // (v3) patch zawiera strukturę folderu zmodyfikowanego
        public string LayoutTop = ""; // foldery najwyższego poziomu tej struktury, np. "exefs, romfs"
        public string Xdelta = "";
        public int SrcWindowMB = 64;
        public List<PatchEntry> Files = new List<PatchEntry>();
    }

    class FileRec
    {
        public string Rel;
        public string Abs;
        public long Size;
        public string[] Parts;
        public string[] LParts;
    }

    class PlanRow
    {
        public PatchEntry E;
        public string Status; // exact | suffix | ambiguous | missing | add
        public FileRec Root;
        public string OutRel;   // ścieżka wg folderu głównego (oryginału)
        public string FinalRel; // ścieżka faktycznego zapisu (struktura z patcha albo OutRel)
    }

    class CancelException : Exception
    {
        public CancelException() : base("Operacja została anulowana") { }
    }

    class ApplyOptions
    {
        public string PatchFile;
        public string RootDir;
        public bool InPlace;
        public string OutDir;
        public bool Backup;
        public bool Force;
        public bool UseRootFolder;
        public bool UseLayout;
    }

    class ApplyCounts
    {
        public int Patched, Added, Already, Missing, Mismatch, Failed;
    }

    // ───────────────────────────── silnik ─────────────────────────────

    class Engine
    {
        public volatile bool Cancelled;
        public Action<string, string> Log = delegate { };       // poziom, tekst
        public Action<double, string> Progress = delegate { };  // 0..1, opis
        Process child;
        long lastTick;
        string skipDir; // folder wyjściowy leżący wewnątrz folderu głównego – nie skanujemy go (inaczej wynik poprzedniego uruchomienia dublowałby pliki)

        const string AppTitle = "XDelta Patcher Lite";

        // ---------- narzędzia ----------

        public void Cancel()
        {
            Cancelled = true;
            Process p = child;
            if (p != null)
            {
                try { p.Kill(); } catch { }
            }
        }

        void Check()
        {
            if (Cancelled) throw new CancelException();
        }

        void Report(double v, string label, bool force)
        {
            long now = Environment.TickCount;
            if (!force && now - lastTick < 80) return;
            lastTick = now;
            Progress(Math.Max(0, Math.Min(1, v)), label);
        }

        static string Hex(byte[] b)
        {
            return BitConverter.ToString(b).Replace("-", "").ToLowerInvariant();
        }

        static bool IsAscii(string s)
        {
            foreach (char c in s) if (c < 0x20 || c > 0x7e) return false;
            return true;
        }

        string HashFile(string file, Action<long> onBytes)
        {
            using (SHA256 h = SHA256.Create())
            using (FileStream fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite, 1 << 20))
            {
                byte[] buf = new byte[1 << 20];
                int n;
                while ((n = fs.Read(buf, 0, buf.Length)) > 0)
                {
                    Check();
                    h.TransformBlock(buf, 0, n, null, 0);
                    if (onBytes != null) onBytes(n);
                }
                h.TransformFinalBlock(new byte[0], 0, 0);
                return Hex(h.Hash);
            }
        }

        public static string SafeRootFolder(string name)
        {
            string n = (name ?? "").Trim();
            if (n.Length == 0 || n == "." || n == "..") return "";
            if (n.IndexOfAny(new char[] { '\\', '/', ':', '*', '?', '"', '<', '>', '|' }) >= 0) return "";
            return n;
        }

        /// <summary>Normalizuje ścieżkę z pola outPath (format v3); zła/niebezpieczna ścieżka = pusty tekst.</summary>
        public static string LayoutOf(string raw)
        {
            if (string.IsNullOrEmpty(raw)) return "";
            string[] parts = raw.Split(new char[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries);
            List<string> ok = new List<string>();
            foreach (string p in parts)
            {
                if (p == ".") continue;
                if (p == ".." || p.IndexOf(':') >= 0) return "";
                ok.Add(p);
            }
            return string.Join("/", ok.ToArray());
        }

        static string SafeJoin(string baseDir, string rel)
        {
            string[] raw = rel.Split(new char[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries);
            List<string> parts = new List<string>();
            foreach (string p in raw)
            {
                if (p == ".") continue;
                if (p == ".." || p.IndexOf(':') >= 0) throw new Exception("Niebezpieczna ścieżka w patchu: \"" + rel + "\"");
                parts.Add(p);
            }
            if (parts.Count == 0) throw new Exception("Pusta ścieżka w patchu: \"" + rel + "\"");
            string full = baseDir;
            foreach (string p in parts) full = System.IO.Path.Combine(full, p);
            string b = System.IO.Path.GetFullPath(baseDir).TrimEnd('\\', '/');
            string f = System.IO.Path.GetFullPath(full);
            if (!f.StartsWith(b + System.IO.Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase))
                throw new Exception("Ścieżka wychodzi poza folder docelowy: \"" + rel + "\"");
            return full;
        }

        static void EnsureDir(string dir)
        {
            if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
        }

        static void MoveFile(string src, string dst)
        {
            EnsureDir(System.IO.Path.GetDirectoryName(dst));
            if (File.Exists(dst)) File.Delete(dst);
            File.Move(src, dst); // między woluminami .NET kopiuje i usuwa
        }

        // ---------- odczyt patcha ----------

        static string Str(Dictionary<string, object> d, string k)
        {
            object v;
            return d.TryGetValue(k, out v) && v != null ? Convert.ToString(v) : "";
        }

        static long Num(Dictionary<string, object> d, string k)
        {
            object v;
            if (d.TryGetValue(k, out v) && v != null)
            {
                try { return Convert.ToInt64(v); } catch { return 0; }
            }
            return 0;
        }

        static bool Bool(Dictionary<string, object> d, string k)
        {
            object v;
            if (d.TryGetValue(k, out v) && v is bool) return (bool)v;
            return false;
        }

        public static PatchManifest ReadManifest(string patchFile)
        {
            using (ZipArchive zip = ZipFile.OpenRead(patchFile))
            {
                ZipArchiveEntry me = zip.GetEntry("manifest.json");
                if (me == null) throw new Exception("To nie jest patch w formacie XDelta Folder Patcher (brak manifest.json).");
                string json;
                using (StreamReader sr = new StreamReader(me.Open(), Encoding.UTF8)) json = sr.ReadToEnd();
                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = int.MaxValue;
                Dictionary<string, object> root = ser.DeserializeObject(json) as Dictionary<string, object>;
                if (root == null || Str(root, "format") != "xdelta-folder-patch")
                    throw new Exception("To nie jest patch w formacie XDelta Folder Patcher.");
                PatchManifest m = new PatchManifest();
                m.Version = (int)Num(root, "version");
                if (m.Version > 3) throw new Exception("Patch utworzono nowszą wersją programu (format v" + m.Version + "). Zaktualizuj program.");
                m.Name = Str(root, "name");
                m.Description = Str(root, "description");
                m.Xdelta = Str(root, "xdelta");
                m.RootFolder = SafeRootFolder(Str(root, "rootFolder"));
                object opt;
                if (root.TryGetValue("options", out opt))
                {
                    Dictionary<string, object> od = opt as Dictionary<string, object>;
                    if (od != null && Num(od, "srcWindowMB") > 0) m.SrcWindowMB = (int)Num(od, "srcWindowMB");
                }
                object files;
                System.Collections.IEnumerable list = root.TryGetValue("files", out files) ? files as System.Collections.IEnumerable : null;
                if (list == null) throw new Exception("Uszkodzony manifest patcha (brak listy plików).");
                List<string> topList = new List<string>();
                foreach (object o in list)
                {
                    Dictionary<string, object> d = o as Dictionary<string, object>;
                    if (d == null) continue;
                    PatchEntry e = new PatchEntry();
                    e.Path = Str(d, "path");
                    e.OutPath = LayoutOf(Str(d, "outPath"));
                    e.Type = Str(d, "type");
                    e.Identical = Bool(d, "identical");
                    e.Entry = Str(d, "entry");
                    e.SourceSize = Num(d, "sourceSize");
                    e.SourceSha = Str(d, "sourceSha256");
                    e.TargetSize = Num(d, "targetSize");
                    e.TargetSha = Str(d, "targetSha256");
                    e.PatchSize = Num(d, "patchSize");
                    m.Files.Add(e);
                    if (e.OutPath.Length > 0)
                    {
                        m.HasLayout = true;
                        int slash = e.OutPath.IndexOf('/');
                        if (slash > 0)
                        {
                            string top = e.OutPath.Substring(0, slash);
                            if (!topList.Contains(top)) topList.Add(top);
                        }
                    }
                }
                topList.Sort(StringComparer.OrdinalIgnoreCase);
                m.LayoutTop = string.Join(", ", topList.ToArray());
                return m;
            }
        }

        // ---------- skanowanie i dopasowanie po strukturze ----------

        List<FileRec> Walk(string root)
        {
            List<FileRec> res = new List<FileRec>();
            Stack<string> stack = new Stack<string>();
            stack.Push("");
            while (stack.Count > 0)
            {
                Check();
                string relDir = stack.Pop();
                string absDir = relDir.Length == 0 ? root : System.IO.Path.Combine(root, relDir.Replace('/', System.IO.Path.DirectorySeparatorChar));
                FileSystemInfo[] items;
                try { items = new DirectoryInfo(absDir).GetFileSystemInfos(); }
                catch (Exception ex) { Log("warn", "Nie można odczytać folderu: " + absDir + " (" + ex.Message + ")"); continue; }
                foreach (FileSystemInfo it in items)
                {
                    string name = it.Name;
                    string rel = relDir.Length == 0 ? name : relDir + "/" + name;
                    bool isDir = (it.Attributes & FileAttributes.Directory) != 0;
                    if (isDir)
                    {
                        if ((it.Attributes & FileAttributes.ReparsePoint) != 0) continue;
                        if (name.StartsWith(".xdp-work-", StringComparison.OrdinalIgnoreCase)) continue;
                        if (name.Equals(".xdp-ascii", StringComparison.OrdinalIgnoreCase)) continue;
                        if (name.Equals("_xdp_backup", StringComparison.OrdinalIgnoreCase)) continue;
                        if (skipDir != null && string.Equals(it.FullName.TrimEnd('\\', '/'), skipDir, StringComparison.OrdinalIgnoreCase)) continue;
                        stack.Push(rel);
                    }
                    else
                    {
                        if (name.Equals("Thumbs.db", StringComparison.OrdinalIgnoreCase) ||
                            name.Equals("desktop.ini", StringComparison.OrdinalIgnoreCase) ||
                            name.Equals(".DS_Store", StringComparison.OrdinalIgnoreCase)) continue;
                        FileInfo fi = it as FileInfo;
                        if (fi == null) continue;
                        FileRec r = new FileRec();
                        r.Rel = rel;
                        r.Abs = fi.FullName;
                        r.Size = fi.Length;
                        r.Parts = rel.Split('/');
                        r.LParts = new string[r.Parts.Length];
                        for (int i = 0; i < r.Parts.Length; i++) r.LParts[i] = r.Parts[i].ToLowerInvariant();
                        res.Add(r);
                    }
                }
            }
            return res;
        }

        class Found
        {
            public string[] Parts;
            public int Common;
            public bool Exact;
            public List<FileRec> Cands = new List<FileRec>();
        }

        static string Prefix(string[] parts, int common)
        {
            int n = parts.Length - common;
            if (n <= 0) return "";
            return string.Join("/", parts, 0, n);
        }

        static string VoteKey(string[] parts, FileRec f, int common)
        {
            return Prefix(parts, common) + "\u0000" + Prefix(f.Parts, common);
        }

        static string MapPath(string rel, string from, string to, bool hasOffset)
        {
            if (!hasOffset) return rel;
            if (from.Length == 0) return to.Length > 0 ? to + "/" + rel : rel;
            if (rel.StartsWith(from + "/", StringComparison.OrdinalIgnoreCase))
            {
                string rest = rel.Substring(from.Length + 1);
                return to.Length > 0 ? to + "/" + rest : rest;
            }
            return rel;
        }

        List<PlanRow> Plan(PatchManifest m, string rootDir)
        {
            Report(0, "Skanowanie folderu głównego…", true);
            List<FileRec> rootFiles = Walk(rootDir);
            Dictionary<string, List<FileRec>> byName = new Dictionary<string, List<FileRec>>();
            foreach (FileRec f in rootFiles)
            {
                string key = f.LParts[f.LParts.Length - 1];
                List<FileRec> arr;
                if (!byName.TryGetValue(key, out arr)) { arr = new List<FileRec>(); byName[key] = arr; }
                arr.Add(f);
            }

            // wpisy wymagające dopasowania: delty oraz pliki „bez zmian”
            List<PatchEntry> toMatch = new List<PatchEntry>();
            foreach (PatchEntry e in m.Files) if (e.Type == "delta" || e.Identical) toMatch.Add(e);

            Dictionary<PatchEntry, Found> found = new Dictionary<PatchEntry, Found>();
            Dictionary<string, int> votes = new Dictionary<string, int>();
            foreach (PatchEntry e in toMatch)
            {
                Check();
                Found fd = new Found();
                fd.Parts = e.Path.Split(new char[] { '/', '\\' }, StringSplitOptions.RemoveEmptyEntries);
                string[] lower = new string[fd.Parts.Length];
                for (int i = 0; i < lower.Length; i++) lower[i] = fd.Parts[i].ToLowerInvariant();
                List<FileRec> cands;
                if (lower.Length > 0 && byName.TryGetValue(lower[lower.Length - 1], out cands))
                {
                    int best = 0;
                    List<FileRec> winners = new List<FileRec>();
                    foreach (FileRec f in cands)
                    {
                        int n = 0;
                        while (n < lower.Length && n < f.LParts.Length && lower[lower.Length - 1 - n] == f.LParts[f.LParts.Length - 1 - n]) n++;
                        if (n > best) { best = n; winners = new List<FileRec>(); winners.Add(f); }
                        else if (n == best && n > 0) winners.Add(f);
                    }
                    FileRec exactOne = null;
                    foreach (FileRec f in winners)
                        if (best == lower.Length && f.LParts.Length == lower.Length) { exactOne = f; break; }
                    fd.Common = best;
                    fd.Exact = exactOne != null;
                    if (exactOne != null) fd.Cands.Add(exactOne); else fd.Cands.AddRange(winners);
                }
                found[e] = fd;
                if (fd.Cands.Count == 1 && fd.Common > 0)
                {
                    string k = VoteKey(fd.Parts, fd.Cands[0], fd.Common);
                    int cur;
                    votes.TryGetValue(k, out cur);
                    votes[k] = cur + 1;
                }
            }

            // najczęstsze przesunięcie prefiksu (dla plików bez odpowiednika)
            string offFrom = "", offTo = "";
            bool hasOffset = false;
            int bestN = 0;
            foreach (KeyValuePair<string, int> kv in votes)
            {
                if (kv.Value > bestN)
                {
                    bestN = kv.Value;
                    string[] ft = kv.Key.Split('\u0000');
                    offFrom = ft[0];
                    offTo = ft.Length > 1 ? ft[1] : "";
                    hasOffset = true;
                }
            }

            List<PlanRow> rows = new List<PlanRow>();
            foreach (PatchEntry e in m.Files)
            {
                PlanRow row = new PlanRow();
                row.E = e;
                Found fd;
                bool matchable = e.Type == "delta" || e.Identical;
                if (!matchable)
                {
                    row.Status = "add";
                    row.OutRel = MapPath(e.Path, offFrom, offTo, hasOffset);
                    rows.Add(row);
                    continue;
                }
                found.TryGetValue(e, out fd);
                if (fd == null || fd.Cands.Count == 0 || fd.Common == 0)
                {
                    if (e.Identical) { row.Status = "add"; row.OutRel = MapPath(e.Path, offFrom, offTo, hasOffset); }
                    else row.Status = "missing";
                    rows.Add(row);
                    continue;
                }
                FileRec pick = fd.Cands[0];
                string status = fd.Exact ? "exact" : "suffix";
                if (fd.Cands.Count > 1)
                {
                    int bestV = -1;
                    bool tie = false;
                    foreach (FileRec c in fd.Cands)
                    {
                        int v;
                        votes.TryGetValue(VoteKey(fd.Parts, c, fd.Common), out v);
                        if (v > bestV) { bestV = v; pick = c; tie = false; }
                        else if (v == bestV) tie = true;
                    }
                    if (tie) status = "ambiguous";
                }
                row.Status = status;
                row.Root = pick;
                row.OutRel = pick.Rel;
                rows.Add(row);
            }
            return rows;
        }

        // ---------- xdelta ----------

        public static string ExtractXdelta()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            string dir = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "XDeltaPatcherLite-" + asm.GetName().Version.ToString());
            string exe = System.IO.Path.Combine(dir, "xdelta3.exe");
            using (Stream rs = asm.GetManifestResourceStream("xdelta3.exe"))
            {
                if (rs == null) throw new Exception("Brak wbudowanego xdelta3.exe (program zbudowano bez zasobu).");
                if (File.Exists(exe) && new FileInfo(exe).Length == rs.Length) return exe;
                EnsureDir(dir);
                try
                {
                    using (FileStream fs = new FileStream(exe, FileMode.Create, FileAccess.Write, FileShare.Read)) rs.CopyTo(fs);
                }
                catch (IOException)
                {
                    // inna kopia programu właśnie zapisuje ten plik – jeśli jest kompletny, używamy go
                    if (!(File.Exists(exe) && new FileInfo(exe).Length == rs.Length)) throw;
                }
            }
            return exe;
        }

        [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        static extern bool CreateHardLink(string lpFileName, string lpExistingFileName, IntPtr lpSecurityAttributes);

        /// <summary>Źródło (-s) ze znakami spoza ASCII jest linkowane/kopiowane do folderu ASCII (kompatybilność z xdelta3.exe).</summary>
        string PrepareSource(string file, out bool temporary)
        {
            temporary = false;
            if (IsAscii(file)) return file;
            string dir = null;
            string[] cands = new string[]
            {
                System.IO.Path.Combine(System.IO.Path.GetPathRoot(System.IO.Path.GetFullPath(file)), ".xdp-ascii"),
                System.IO.Path.Combine(Environment.GetEnvironmentVariable("ProgramData") ?? "C:\\ProgramData", "xdp-ascii"),
                System.IO.Path.Combine(System.IO.Path.GetTempPath(), "xdp-ascii")
            };
            foreach (string c in cands)
            {
                if (!IsAscii(c)) continue;
                try { EnsureDir(c); dir = c; break; } catch { }
            }
            if (dir == null) return file; // ostatnia szansa – xdelta 3.3 obsługuje Unicode
            string dst = System.IO.Path.Combine(dir, "src-" + Guid.NewGuid().ToString("N") + ".bin");
            bool linked = false;
            try { linked = CreateHardLink(dst, file, IntPtr.Zero); }
            catch (Exception) { linked = false; } // brak kernel32 (np. test pod Linuksem) – użyjemy kopii
            if (!linked)
            {
                Log("info", "Kopiuję plik źródłowy do ścieżki ASCII: " + System.IO.Path.GetFileName(file));
                File.Copy(file, dst, true);
            }
            temporary = true;
            return dst;
        }

        string Decode(string xdelta, string source, Stream deltaIn, string outTmp, long windowBytes, Action<long> onOut)
        {
            ProcessStartInfo psi = new ProcessStartInfo(xdelta);
            psi.Arguments = "-d -c -f -a -B " + windowBytes + " -s \"" + source + "\"";
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardInput = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardError = true;
            using (Process p = Process.Start(psi))
            {
                child = p;
                StringBuilder err = new StringBuilder();
                p.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs ea)
                {
                    if (ea.Data != null) lock (err) { if (err.Length < 4000) err.AppendLine(ea.Data); }
                };
                p.BeginErrorReadLine();
                Thread feeder = new Thread(delegate()
                {
                    try
                    {
                        byte[] buf = new byte[1 << 20];
                        int n;
                        Stream si = p.StandardInput.BaseStream;
                        while ((n = deltaIn.Read(buf, 0, buf.Length)) > 0)
                        {
                            if (Cancelled) break;
                            si.Write(buf, 0, n);
                        }
                        si.Flush();
                    }
                    catch { /* xdelta zakończył się wcześniej – błąd zgłosi kod wyjścia */ }
                    finally { try { p.StandardInput.Close(); } catch { } }
                });
                feeder.IsBackground = true;
                feeder.Start();

                string sha;
                using (SHA256 h = SHA256.Create())
                using (FileStream fs = new FileStream(outTmp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20))
                {
                    Stream so = p.StandardOutput.BaseStream;
                    byte[] ob = new byte[1 << 20];
                    int r;
                    while ((r = so.Read(ob, 0, ob.Length)) > 0)
                    {
                        if (Cancelled) { try { p.Kill(); } catch { } break; }
                        h.TransformBlock(ob, 0, r, null, 0);
                        fs.Write(ob, 0, r);
                        if (onOut != null) onOut(r);
                    }
                    h.TransformFinalBlock(new byte[0], 0, 0);
                    sha = Hex(h.Hash);
                }
                p.WaitForExit();
                feeder.Join(2000);
                child = null;
                if (Cancelled) { try { File.Delete(outTmp); } catch { } throw new CancelException(); }
                if (p.ExitCode != 0)
                {
                    try { File.Delete(outTmp); } catch { }
                    string msg;
                    lock (err) { msg = err.ToString().Trim().Replace("\r\n", " | ").Replace("\n", " | "); }
                    throw new Exception("xdelta3: " + (msg.Length > 0 ? msg : "kod wyjścia " + p.ExitCode));
                }
                return sha;
            }
        }

        // ---------- stosowanie patcha ----------

        public ApplyCounts Apply(ApplyOptions o, out string destOut, out string backupOut)
        {
            destOut = null;
            backupOut = null;
            if (!File.Exists(o.PatchFile)) throw new Exception("Nie wskazano pliku patcha.");
            if (string.IsNullOrEmpty(o.RootDir) || !Directory.Exists(o.RootDir)) throw new Exception("Nie wskazano (lub nie istnieje) folderu głównego z oryginałem.");
            string destBase;
            if (!o.InPlace)
            {
                if (string.IsNullOrEmpty(o.OutDir)) throw new Exception("Nie wskazano folderu wyjściowego.");
                if (string.Equals(System.IO.Path.GetFullPath(o.OutDir).TrimEnd('\\'), System.IO.Path.GetFullPath(o.RootDir).TrimEnd('\\'), StringComparison.OrdinalIgnoreCase))
                    throw new Exception("Folder wyjściowy jest taki sam jak folder główny. Wybierz inny albo użyj trybu „w miejscu”.");
                destBase = o.OutDir;
            }
            else destBase = o.RootDir;

            string xdelta = Environment.GetEnvironmentVariable("XDP_XDELTA3"); // tylko do testów/diagnostyki
            if (string.IsNullOrEmpty(xdelta)) xdelta = ExtractXdelta();
            Log("info", "xdelta3 3.3.0 (" + (xdelta.IndexOf("XDeltaPatcherLite") >= 0 ? "wbudowany" : xdelta) + ")");
            DateTime started = DateTime.Now;
            PatchManifest m = ReadManifest(o.PatchFile);
            if (!o.InPlace && o.UseRootFolder && m.RootFolder.Length > 0)
            {
                destBase = SafeJoin(destBase, m.RootFolder);
                Log("info", "Folder główny z patcha: " + m.RootFolder);
            }
            destOut = destBase;
            skipDir = o.InPlace ? null : System.IO.Path.GetFullPath(destBase).TrimEnd('\\', '/');

            List<PlanRow> rows = Plan(m, o.RootDir);
            // Struktura folderu zmodyfikowanego (np. romfs/…, exefs/…) – tylko w trybie „nowy folder”.
            // W trybie „w miejscu” pliki trafiają tam, gdzie leży oryginał w folderze głównym.
            bool useLayout = !o.InPlace && o.UseLayout;
            int layoutCount = 0;
            foreach (PlanRow pr in rows)
            {
                bool lay = useLayout && pr.E.OutPath.Length > 0;
                pr.FinalRel = lay ? pr.E.OutPath : pr.OutRel;
                if (lay) layoutCount++;
            }
            if (layoutCount > 0) Log("info", "Struktura folderu zmodyfikowanego z patcha: " + layoutCount + " plik(ów) trafi do ścieżek zgodnych z folderem źródłowym patcha");
            else if (!o.InPlace && o.UseLayout) Log("info", "Patch bez zapisanej struktury (starszy format) – ścieżki wynikowe wg folderu głównego.");
            EnsureDir(destBase);
            string work = System.IO.Path.Combine(destBase, ".xdp-work-" + Guid.NewGuid().ToString("N").Substring(0, 8));
            EnsureDir(work);
            string backupRoot = System.IO.Path.Combine(System.IO.Path.Combine(o.RootDir, "_xdp_backup"), DateTime.Now.ToString("yyyyMMdd-HHmmss"));
            bool backupUsed = false;
            ApplyCounts c = new ApplyCounts();

            double total = 1;
            foreach (PlanRow r in rows) total += (r.E.Type == "delta" ? r.E.SourceSize + r.E.TargetSize : r.E.TargetSize * (r.Root != null ? 2 : 1));
            double done = 0;
            long windowBytes = (long)Math.Max(m.SrcWindowMB, 64) * 1024 * 1024;

            try
            {
                using (ZipArchive zip = ZipFile.OpenRead(o.PatchFile))
                {
                    for (int i = 0; i < rows.Count; i++)
                    {
                        Check();
                        PlanRow r = rows[i];
                        PatchEntry e = r.E;
                        string tmp = System.IO.Path.Combine(work, "o-" + i + ".tmp");
                        string label = (i + 1) + "/" + rows.Count + "  " + e.Path;
                        try
                        {
                            if (r.Status == "missing")
                            {
                                c.Missing++;
                                Log("warn", "✗ brak pliku źródłowego: " + e.Path);
                                done += e.SourceSize + e.TargetSize;
                                continue;
                            }

                            if (e.Type == "add" && r.Root != null)
                            {
                                // plik „bez zmian” – jeśli w folderze głównym jest identyczny, nic nie trzeba zapisywać
                                string same = HashFile(r.Root.Abs, null);
                                done += e.TargetSize;
                                if (same == e.TargetSha)
                                {
                                    c.Already++;
                                    Log("info", "= bez zmian: " + r.FinalRel);
                                    if (!o.InPlace)
                                    {
                                        string cp = SafeJoin(destBase, r.FinalRel);
                                        EnsureDir(System.IO.Path.GetDirectoryName(cp));
                                        File.Copy(r.Root.Abs, cp, true);
                                    }
                                    continue;
                                }
                                Log("warn", "! plik w folderze głównym różni się od wersji z patcha – zostanie zastąpiony: " + r.FinalRel);
                            }

                            if (e.Type == "add")
                            {
                                Report(done / total, label, false);
                                ZipArchiveEntry ze = zip.GetEntry(e.Entry);
                                if (ze == null) throw new Exception("Brak wpisu \"" + e.Entry + "\" w patchu (uszkodzony plik?)");
                                string sha;
                                using (SHA256 h = SHA256.Create())
                                using (Stream zs = ze.Open())
                                using (FileStream fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None, 1 << 20))
                                {
                                    byte[] buf = new byte[1 << 20];
                                    int n;
                                    while ((n = zs.Read(buf, 0, buf.Length)) > 0)
                                    {
                                        Check();
                                        h.TransformBlock(buf, 0, n, null, 0);
                                        fs.Write(buf, 0, n);
                                        done += n;
                                        Report(done / total, label, false);
                                    }
                                    h.TransformFinalBlock(new byte[0], 0, 0);
                                    sha = Hex(h.Hash);
                                }
                                if (sha != e.TargetSha) throw new Exception("Suma kontrolna pliku się nie zgadza (patch uszkodzony?)");
                                FinishFile(tmp, r.FinalRel, destBase, o, backupRoot, ref backupUsed);
                                c.Added++;
                                Log("info", "+ " + r.FinalRel);
                                continue;
                            }

                            // delta
                            Report(done / total, "Weryfikacja: " + label, false);
                            long seen = 0;
                            string srcSha = HashFile(r.Root.Abs, delegate(long n2)
                            {
                                done += n2;
                                seen += n2;
                                Report(done / total, "Weryfikacja: " + label, false);
                            });
                            done += Math.Max(0, e.SourceSize - seen);
                            if (srcSha == e.TargetSha)
                            {
                                c.Already++;
                                Log("info", "✓ już załatany: " + r.FinalRel);
                                if (!o.InPlace)
                                {
                                    string cp2 = SafeJoin(destBase, r.FinalRel);
                                    EnsureDir(System.IO.Path.GetDirectoryName(cp2));
                                    File.Copy(r.Root.Abs, cp2, true);
                                }
                                done += e.TargetSize;
                                continue;
                            }
                            if (srcSha != e.SourceSha && !o.Force)
                            {
                                c.Mismatch++;
                                Log("warn", "✗ zła wersja pliku źródłowego (SHA-256): " + r.Root.Rel);
                                done += e.TargetSize;
                                continue;
                            }
                            if (srcSha != e.SourceSha) Log("warn", "! wymuszono patchowanie mimo niezgodnej sumy: " + r.Root.Rel);

                            ZipArchiveEntry de = zip.GetEntry(e.Entry);
                            if (de == null) throw new Exception("Brak wpisu \"" + e.Entry + "\" w patchu (uszkodzony plik?)");
                            bool temp;
                            string src = PrepareSource(r.Root.Abs, out temp);
                            string outSha;
                            try
                            {
                                using (Stream ds = de.Open())
                                {
                                    outSha = Decode(xdelta, src, ds, tmp, windowBytes, delegate(long n3)
                                    {
                                        done += n3;
                                        Report(done / total, "Stosowanie delty: " + label, false);
                                    });
                                }
                            }
                            finally
                            {
                                if (temp) { try { File.Delete(src); } catch { } }
                            }
                            if (outSha != e.TargetSha)
                            {
                                try { File.Delete(tmp); } catch { }
                                throw new Exception("Weryfikacja wyniku nie powiodła się (SHA-256 różni się od oczekiwanego)");
                            }
                            FinishFile(tmp, r.FinalRel, destBase, o, backupRoot, ref backupUsed);
                            c.Patched++;
                            Log("info", "✓ " + r.FinalRel);
                        }
                        catch (CancelException) { throw; }
                        catch (Exception ex)
                        {
                            c.Failed++;
                            Log("error", "Błąd przy \"" + e.Path + "\": " + ex.Message);
                            try { if (File.Exists(tmp)) File.Delete(tmp); } catch { }
                        }
                    }
                }
                Report(1, "Gotowe", true);
                if (backupUsed) backupOut = backupRoot;
                Log(c.Failed == 0 ? "success" : "warn", string.Format(
                    "Zakończono w {0:0.0} s: załatane {1}, nowe {2}, już załatane {3}, brak {4}, zła wersja {5}, błędy {6}",
                    (DateTime.Now - started).TotalSeconds, c.Patched, c.Added, c.Already, c.Missing, c.Mismatch, c.Failed));
                return c;
            }
            finally
            {
                try { Directory.Delete(work, true); } catch { }
            }
        }

        void FinishFile(string tmp, string outRel, string destBase, ApplyOptions o, string backupRoot, ref bool backupUsed)
        {
            string dest = SafeJoin(destBase, outRel);
            if (o.InPlace && File.Exists(dest))
            {
                if (o.Backup)
                {
                    string bpath = SafeJoin(backupRoot, outRel);
                    MoveFile(dest, bpath);
                    backupUsed = true;
                    try { MoveFile(tmp, dest); }
                    catch
                    {
                        try { MoveFile(bpath, dest); } catch { }
                        throw;
                    }
                    return;
                }
                File.Delete(dest);
            }
            MoveFile(tmp, dest);
        }
    }

    // ───────────────────────────── interfejs ─────────────────────────────

    class FlatProgress : Control
    {
        double v;
        public FlatProgress()
        {
            SetStyle(ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint, true);
            Height = 12;
        }
        public double Value
        {
            get { return v; }
            set { v = Math.Max(0, Math.Min(1, value)); Invalidate(); }
        }
        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.Clear(Color.FromArgb(24, 32, 52));
            int w = (int)(Width * v);
            if (w > 0)
            {
                using (LinearGradientBrush br = new LinearGradientBrush(new Rectangle(0, 0, Math.Max(w, 2), Math.Max(Height, 2)), Color.FromArgb(139, 92, 246), Color.FromArgb(6, 182, 212), 0f))
                    e.Graphics.FillRectangle(br, 0, 0, w, Height);
            }
        }
    }

    class MainForm : Form
    {
        static readonly Color Bg = Color.FromArgb(11, 16, 32);
        static readonly Color Panel2 = Color.FromArgb(20, 27, 45);
        static readonly Color Fg = Color.FromArgb(226, 232, 240);
        static readonly Color Muted = Color.FromArgb(148, 163, 184);
        static readonly Color Accent = Color.FromArgb(124, 92, 255);

        TextBox tbPatch, tbRoot, tbOut, log;
        Button bPatch, bRoot, bOut, bApply, bCancel, bClear;
        RadioButton rbFolder, rbInPlace;
        CheckBox cbRootFolder, cbLayout, cbBackup, cbForce;
        Label lblInfo, lblStatus;
        FlatProgress prog;
        PatchManifest manifest;
        Engine engine;
        Thread worker;
        readonly string settingsFile = System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "XDeltaPatcherLite", "settings.ini");

        public MainForm(string initialPatch)
        {
            Text = "XDelta Patcher Lite v" + typeof(MainForm).Assembly.GetName().Version.ToString(3);
            Font = new Font("Segoe UI", 9F);
            BackColor = Bg;
            ForeColor = Fg;
            ClientSize = new Size(760, 720);
            MinimumSize = new Size(640, 640);
            StartPosition = FormStartPosition.CenterScreen;
            AllowDrop = true;
            DragEnter += OnDragEnter;
            DragDrop += OnDragDrop;

            TableLayoutPanel t = new TableLayoutPanel();
            t.Dock = DockStyle.Fill;
            t.Padding = new Padding(18, 14, 18, 14);
            t.ColumnCount = 2;
            t.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            t.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            Controls.Add(t);

            Label title = new Label();
            title.Text = "XDelta Patcher Lite";
            title.Font = new Font("Segoe UI Semibold", 16F);
            title.AutoSize = true;
            Label sub = new Label();
            sub.Text = "Tylko stosowanie patchy .xdp na całych folderach · xdelta 3.3.0 · przeciągnij tu plik .xdp lub foldery";
            sub.ForeColor = Muted;
            sub.AutoSize = true;
            sub.Margin = new Padding(3, 0, 3, 8);
            AddSpan(t, title);
            AddSpan(t, sub);

            AddSpan(t, Heading("1. Plik patcha (.xdp)"));
            tbPatch = MakeBox();
            bPatch = MakeButton("Wybierz…", false);
            bPatch.Click += delegate { PickPatch(); };
            tbPatch.Leave += delegate { LoadPatchInfo(); };
            AddRow(t, tbPatch, bPatch);
            lblInfo = new Label();
            lblInfo.AutoSize = true;
            lblInfo.ForeColor = Muted;
            lblInfo.MaximumSize = new Size(700, 0);
            lblInfo.Margin = new Padding(3, 2, 3, 6);
            AddSpan(t, lblInfo);

            AddSpan(t, Heading("2. Folder główny (oryginał)"));
            tbRoot = MakeBox();
            bRoot = MakeButton("Wybierz…", false);
            bRoot.Click += delegate { PickFolder(tbRoot, "Wybierz folder główny z oryginalnymi plikami"); SuggestOut(); };
            tbRoot.Leave += delegate { SuggestOut(); };
            AddRow(t, tbRoot, bRoot);

            AddSpan(t, Heading("3. Gdzie zapisać wynik"));
            FlowLayoutPanel modes = new FlowLayoutPanel();
            modes.AutoSize = true;
            modes.WrapContents = false;
            rbFolder = new RadioButton();
            rbFolder.Text = "Nowy folder (struktura zachowana)";
            rbFolder.AutoSize = true;
            rbFolder.Checked = true;
            rbInPlace = new RadioButton();
            rbInPlace.Text = "W miejscu (z kopią zapasową)";
            rbInPlace.AutoSize = true;
            rbFolder.CheckedChanged += delegate { UpdateEnabled(); };
            modes.Controls.Add(rbFolder);
            modes.Controls.Add(rbInPlace);
            AddSpan(t, modes);
            tbOut = MakeBox();
            bOut = MakeButton("Wybierz…", false);
            bOut.Click += delegate { PickFolder(tbOut, "Wybierz (lub utwórz) folder wyjściowy"); };
            AddRow(t, tbOut, bOut);

            FlowLayoutPanel opts = new FlowLayoutPanel();
            opts.FlowDirection = FlowDirection.TopDown;
            opts.AutoSize = true;
            opts.WrapContents = false;
            cbRootFolder = new CheckBox();
            cbRootFolder.Text = "Odtwórz folder główny z patcha";
            cbRootFolder.AutoSize = true;
            cbRootFolder.Checked = true;
            cbRootFolder.Enabled = false;
            cbLayout = new CheckBox();
            cbLayout.Text = "Odtwórz strukturę folderu z patcha (np. romfs, exefs)";
            cbLayout.AutoSize = true;
            cbLayout.Checked = true;
            cbLayout.Enabled = false;
            cbBackup = new CheckBox();
            cbBackup.Text = "Kopia zapasowa zastępowanych plików (_xdp_backup)";
            cbBackup.AutoSize = true;
            cbBackup.Checked = true;
            cbForce = new CheckBox();
            cbForce.Text = "Ignoruj niezgodność wersji pliku (niezalecane)";
            cbForce.AutoSize = true;
            opts.Controls.Add(cbRootFolder);
            opts.Controls.Add(cbLayout);
            opts.Controls.Add(cbBackup);
            opts.Controls.Add(cbForce);
            AddSpan(t, opts);

            FlowLayoutPanel btns = new FlowLayoutPanel();
            btns.AutoSize = true;
            btns.Margin = new Padding(0, 10, 0, 6);
            bApply = MakeButton("Zastosuj patch", true);
            bApply.Width = 180;
            bApply.Height = 38;
            bApply.Click += delegate { StartApply(); };
            bCancel = MakeButton("Anuluj", false);
            bCancel.Height = 38;
            bCancel.Enabled = false;
            bCancel.Click += delegate { if (engine != null) engine.Cancel(); };
            bClear = MakeButton("Wyczyść wszystko", false);
            bClear.Width = 140;
            bClear.Height = 38;
            bClear.Click += delegate { ClearAll(); };
            btns.Controls.Add(bApply);
            btns.Controls.Add(bCancel);
            btns.Controls.Add(bClear);
            AddSpan(t, btns);

            prog = new FlatProgress();
            prog.Dock = DockStyle.Top;
            prog.Margin = new Padding(3, 4, 3, 2);
            AddSpan(t, prog);
            lblStatus = new Label();
            lblStatus.AutoSize = true;
            lblStatus.ForeColor = Muted;
            lblStatus.Text = "Gotowy.";
            lblStatus.MaximumSize = new Size(700, 0);
            AddSpan(t, lblStatus);

            log = new TextBox();
            log.Multiline = true;
            log.ReadOnly = true;
            log.ScrollBars = ScrollBars.Vertical;
            log.BackColor = Panel2;
            log.ForeColor = Fg;
            log.BorderStyle = BorderStyle.FixedSingle;
            log.Font = new Font("Consolas", 9F);
            log.Dock = DockStyle.Fill;
            log.Margin = new Padding(3, 6, 3, 3);
            // ostatni wiersz (dziennik) zajmuje resztę miejsca
            t.RowStyles.Add(new RowStyle(SizeType.Percent, 100));
            t.RowCount = t.RowStyles.Count;
            t.Controls.Add(log, 0, t.RowCount - 1);
            t.SetColumnSpan(log, 2);

            LoadSettings();
            if (!string.IsNullOrEmpty(initialPatch)) tbPatch.Text = initialPatch;
            LoadPatchInfo();
            UpdateEnabled();
            FormClosing += delegate(object s, FormClosingEventArgs ev)
            {
                if (worker != null && worker.IsAlive)
                {
                    if (MessageBox.Show("Trwa stosowanie patcha. Przerwać i zamknąć program?", "XDelta Patcher Lite", MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) { ev.Cancel = true; return; }
                    if (engine != null) engine.Cancel();
                }
                SaveSettings();
            };
        }

        // ---- budowanie kontrolek ----

        void AddSpan(TableLayoutPanel t, Control c)
        {
            t.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            t.RowCount = t.RowStyles.Count;
            t.Controls.Add(c, 0, t.RowCount - 1);
            t.SetColumnSpan(c, 2);
        }

        void AddRow(TableLayoutPanel t, Control box, Control btn)
        {
            t.RowStyles.Add(new RowStyle(SizeType.AutoSize));
            t.RowCount = t.RowStyles.Count;
            t.Controls.Add(box, 0, t.RowCount - 1);
            t.Controls.Add(btn, 1, t.RowCount - 1);
        }

        Label Heading(string text)
        {
            Label l = new Label();
            l.Text = text;
            l.AutoSize = true;
            l.Font = new Font("Segoe UI Semibold", 10F);
            l.Margin = new Padding(3, 10, 3, 3);
            return l;
        }

        TextBox MakeBox()
        {
            TextBox b = new TextBox();
            b.Dock = DockStyle.Fill;
            b.BackColor = Panel2;
            b.ForeColor = Fg;
            b.BorderStyle = BorderStyle.FixedSingle;
            b.Margin = new Padding(3, 3, 3, 3);
            return b;
        }

        Button MakeButton(string text, bool primary)
        {
            Button b = new Button();
            b.Text = text;
            b.FlatStyle = FlatStyle.Flat;
            b.FlatAppearance.BorderSize = primary ? 0 : 1;
            b.FlatAppearance.BorderColor = Color.FromArgb(60, 72, 100);
            b.BackColor = primary ? Accent : Panel2;
            b.ForeColor = Color.White;
            b.Height = 28;
            b.Width = 100;
            b.UseVisualStyleBackColor = false;
            b.Cursor = Cursors.Hand;
            return b;
        }

        // ---- logika interfejsu ----

        void UpdateEnabled()
        {
            bool busy = worker != null && worker.IsAlive;
            bool inplace = rbInPlace.Checked;
            tbPatch.Enabled = bPatch.Enabled = tbRoot.Enabled = bRoot.Enabled = !busy;
            rbFolder.Enabled = rbInPlace.Enabled = !busy;
            tbOut.Enabled = bOut.Enabled = !busy && !inplace;
            cbBackup.Enabled = !busy && inplace;
            cbForce.Enabled = !busy;
            cbRootFolder.Enabled = !busy && !inplace && manifest != null && manifest.RootFolder.Length > 0;
            cbLayout.Enabled = !busy && !inplace && manifest != null && manifest.HasLayout;
            bClear.Enabled = !busy;
            bApply.Enabled = !busy;
            bCancel.Enabled = busy;
        }

        /// <summary>Czyści wszystko: ścieżki, informacje o patchu, postęp i dziennik.</summary>
        void ClearAll()
        {
            if (worker != null && worker.IsAlive) return;
            tbPatch.Text = "";
            tbRoot.Text = "";
            tbOut.Text = "";
            manifest = null;
            lblInfo.Text = "";
            lblInfo.ForeColor = Muted;
            log.Clear();
            prog.Value = 0;
            lblStatus.Text = "Gotowy.";
            cbForce.Checked = false;
            cbRootFolder.Checked = true;
            cbLayout.Checked = true;
            rbFolder.Checked = true;
            UpdateEnabled();
        }

        void PickPatch()
        {
            using (OpenFileDialog d = new OpenFileDialog())
            {
                d.Title = "Wybierz plik patcha";
                d.Filter = "Patch XDelta (*.xdp)|*.xdp|Wszystkie pliki (*.*)|*.*";
                if (File.Exists(tbPatch.Text)) d.InitialDirectory = System.IO.Path.GetDirectoryName(tbPatch.Text);
                if (d.ShowDialog(this) == DialogResult.OK) { tbPatch.Text = d.FileName; LoadPatchInfo(); }
            }
        }

        void PickFolder(TextBox target, string title)
        {
            using (FolderBrowserDialog d = new FolderBrowserDialog())
            {
                d.Description = title;
                d.ShowNewFolderButton = true;
                if (Directory.Exists(target.Text)) d.SelectedPath = target.Text;
                if (d.ShowDialog(this) == DialogResult.OK) target.Text = d.SelectedPath;
            }
        }

        void LoadPatchInfo()
        {
            manifest = null;
            lblInfo.Text = "";
            string p = tbPatch.Text.Trim().Trim('"');
            if (p.Length == 0 || !File.Exists(p)) { UpdateEnabled(); return; }
            try
            {
                manifest = Engine.ReadManifest(p);
                int d = 0, a = 0, id = 0;
                long target = 0;
                foreach (PatchEntry e in manifest.Files)
                {
                    target += e.TargetSize;
                    if (e.Type == "delta") d++; else if (e.Identical) id++; else a++;
                }
                lblInfo.ForeColor = Muted;
                lblInfo.Text = (manifest.Name.Length > 0 ? manifest.Name + " · " : "") + manifest.Files.Count + " plików (delty " + d + ", nowe " + a + ", bez zmian " + id + ") · wynik " + FormatBytes(target)
                    + (manifest.HasLayout && manifest.LayoutTop.Length > 0 ? " · struktura: " + manifest.LayoutTop : (manifest.HasLayout ? "" : " · bez zapisanej struktury (starszy patch)"))
                    + (manifest.RootFolder.Length > 0 ? " · folder główny: " + manifest.RootFolder : "")
                    + (manifest.Description.Length > 0 ? "\r\n" + manifest.Description : "");
                SuggestOut();
            }
            catch (Exception ex)
            {
                lblInfo.ForeColor = Color.FromArgb(253, 164, 175);
                lblInfo.Text = ex.Message;
            }
            UpdateEnabled();
        }

        /// <summary>Podpowiada folder wyjściowy (&lt;folder główny&gt;_patched), jeśli pole jest puste.</summary>
        void SuggestOut()
        {
            string root = tbRoot.Text.Trim().Trim('"').TrimEnd('\\', '/');
            if (tbOut.Text.Length > 0 || root.Length < 4) return;
            tbOut.Text = root + "_patched";
        }

        static string FormatBytes(long n)
        {
            string[] u = new string[] { "B", "KB", "MB", "GB", "TB" };
            double v = n;
            int i = 0;
            while (v >= 1024 && i < u.Length - 1) { v /= 1024; i++; }
            return (i == 0 ? v.ToString("0") : v.ToString("0.##")) + " " + u[i];
        }

        void OnDragEnter(object sender, DragEventArgs e)
        {
            if (e.Data.GetDataPresent(DataFormats.FileDrop)) e.Effect = DragDropEffects.Copy;
        }

        void OnDragDrop(object sender, DragEventArgs e)
        {
            if (worker != null && worker.IsAlive) return;
            string[] paths = e.Data.GetData(DataFormats.FileDrop) as string[];
            if (paths == null) return;
            int folders = 0;
            foreach (string p in paths)
            {
                if (Directory.Exists(p))
                {
                    // pierwszy upuszczony folder = folder główny, drugi = folder wyjściowy
                    if (folders == 0) { tbRoot.Text = p; SuggestOut(); }
                    else if (folders == 1 && rbFolder.Checked) tbOut.Text = p;
                    folders++;
                }
                else if (File.Exists(p))
                {
                    tbPatch.Text = p;
                    LoadPatchInfo();
                }
            }
        }

        /// <summary>Bezpieczne wywołanie w wątku interfejsu (okno mogło zostać zamknięte w trakcie pracy).</summary>
        void UiPost(Action a)
        {
            try
            {
                if (IsDisposed || !IsHandleCreated) return;
                BeginInvoke(a);
            }
            catch (ObjectDisposedException) { }
            catch (InvalidOperationException) { }
        }

        void Append(string level, string msg)
        {
            string prefix = level == "error" ? "[BŁĄD] " : level == "warn" ? "[!] " : level == "success" ? "[OK] " : "";
            log.AppendText(DateTime.Now.ToString("HH:mm:ss") + "  " + prefix + msg + "\r\n");
        }

        void StartApply()
        {
            string patch = tbPatch.Text.Trim().Trim('"');
            string root = tbRoot.Text.Trim().Trim('"');
            string outDir = tbOut.Text.Trim().Trim('"');
            if (manifest == null) { MessageBox.Show(this, "Wskaż poprawny plik patcha (.xdp).", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            if (!Directory.Exists(root)) { MessageBox.Show(this, "Wskaż folder główny z oryginalnymi plikami.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            if (!rbInPlace.Checked && outDir.Length == 0) { MessageBox.Show(this, "Wskaż folder wyjściowy.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning); return; }
            if (rbInPlace.Checked)
            {
                string q = cbBackup.Checked
                    ? "Pliki w folderze głównym zostaną nadpisane (kopie zapasowe trafią do podfolderu _xdp_backup). Kontynuować?"
                    : "UWAGA: pliki w folderze głównym zostaną nadpisane BEZ kopii zapasowej. Kontynuować?";
                if (MessageBox.Show(this, q, Text, MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
            }

            ApplyOptions o = new ApplyOptions();
            o.PatchFile = patch;
            o.RootDir = root;
            o.InPlace = rbInPlace.Checked;
            o.OutDir = outDir;
            o.Backup = cbBackup.Checked;
            o.Force = cbForce.Checked;
            o.UseRootFolder = cbRootFolder.Checked;
            o.UseLayout = cbLayout.Checked;

            log.Clear();
            prog.Value = 0;
            SaveSettings();
            engine = new Engine();
            Engine eng = engine;
            eng.Log = delegate(string lvl, string msg) { UiPost(delegate { Append(lvl, msg); }); };
            eng.Progress = delegate(double v, string label) { UiPost(delegate { prog.Value = v; lblStatus.Text = label; }); };

            worker = new Thread(delegate()
            {
                ApplyCounts c = null;
                string dest = null, backup = null, error = null;
                bool cancelled = false;
                try { c = eng.Apply(o, out dest, out backup); }
                catch (CancelException) { cancelled = true; }
                catch (Exception ex) { error = ex.Message; }
                UiPost(delegate { Finished(c, dest, backup, error, cancelled); });
            });
            worker.IsBackground = true;
            worker.SetApartmentState(ApartmentState.MTA);
            worker.Start();
            UpdateEnabled();
        }

        void Finished(ApplyCounts c, string dest, string backup, string error, bool cancelled)
        {
            worker = null;
            UpdateEnabled();
            if (cancelled) { Append("warn", "Operacja została anulowana."); lblStatus.Text = "Anulowano."; return; }
            if (error != null)
            {
                Append("error", error);
                lblStatus.Text = "Błąd.";
                MessageBox.Show(this, error, Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }
            int okCount = c.Patched + c.Added + c.Already;
            bool ok = c.Failed == 0 && okCount > 0;
            bool warn = ok && (c.Missing > 0 || c.Mismatch > 0);
            lblStatus.Text = ok ? "Gotowe." : "Zakończono z błędami.";
            string msg = string.Format("Załatane: {0}\r\nNowe: {1}\r\nJuż załatane / bez zmian: {2}\r\nBrak źródła: {3}\r\nZła wersja: {4}\r\nBłędy: {5}",
                c.Patched, c.Added, c.Already, c.Missing, c.Mismatch, c.Failed);
            if (backup != null) msg += "\r\n\r\nKopie zapasowe: " + backup;
            if (dest != null) msg += "\r\n\r\nWynik: " + dest;
            MessageBox.Show(this, msg, ok ? (warn ? "Patch zastosowany z ostrzeżeniami" : "Patch zastosowany") : "Nie udało się zastosować patcha", MessageBoxButtons.OK, ok && !warn ? MessageBoxIcon.Information : MessageBoxIcon.Warning);
            if (okCount > 0 && dest != null && Directory.Exists(dest))
            {
                try { Process.Start("explorer.exe", "\"" + dest + "\""); } catch { }
            }
        }

        // ---- ustawienia (ostatnio użyte ścieżki) ----

        void LoadSettings()
        {
            try
            {
                if (!File.Exists(settingsFile)) return;
                foreach (string line in File.ReadAllLines(settingsFile, Encoding.UTF8))
                {
                    int i = line.IndexOf('=');
                    if (i <= 0) continue;
                    string k = line.Substring(0, i), v = line.Substring(i + 1);
                    if (k == "root") tbRoot.Text = v;
                    else if (k == "out") tbOut.Text = v;
                    else if (k == "inplace") rbInPlace.Checked = v == "1";
                    else if (k == "patch" && tbPatch.Text.Length == 0) tbPatch.Text = v;
                }
            }
            catch { }
        }

        void SaveSettings()
        {
            try
            {
                Directory.CreateDirectory(System.IO.Path.GetDirectoryName(settingsFile));
                File.WriteAllLines(settingsFile, new string[]
                {
                    "patch=" + tbPatch.Text, "root=" + tbRoot.Text, "out=" + tbOut.Text, "inplace=" + (rbInPlace.Checked ? "1" : "0")
                }, Encoding.UTF8);
            }
            catch { }
        }
    }

    static class Program
    {
        [DllImport("user32.dll")]
        static extern bool SetProcessDPIAware();

        [STAThread]
        static void Main(string[] args)
        {
            try { SetProcessDPIAware(); } catch { }
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            string patch = null;
            if (args.Length > 0 && File.Exists(args[0])) patch = args[0];
            Application.Run(new MainForm(patch));
        }
    }
}
