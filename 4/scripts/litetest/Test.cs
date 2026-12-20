// Konsolowy test silnika Lite (bez WinForms): args = patch root out folder|inplace
using System;
namespace XdpLite
{
    static class TestMain
    {
        static int Main(string[] a)
        {
            Engine e = new Engine();
            e.Log = delegate(string l, string m) { Console.WriteLine("[" + l + "] " + m); };
            e.Progress = delegate(double v, string s) { };
            ApplyOptions o = new ApplyOptions();
            o.PatchFile = a[0]; o.RootDir = a[1]; o.OutDir = a[2];
            o.InPlace = a[3] == "inplace"; o.Backup = true; o.UseRootFolder = true; o.UseLayout = true;
            string d, b;
            ApplyCounts c = e.Apply(o, out d, out b);
            Console.WriteLine("COUNTS patched=" + c.Patched + " added=" + c.Added + " already=" + c.Already + " missing=" + c.Missing + " mismatch=" + c.Mismatch + " failed=" + c.Failed + " dest=" + d + " backup=" + b);
            return c.Failed;
        }
    }
}
