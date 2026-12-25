#!/usr/bin/env bash
# Kontrola kompilacji CALEGO lite/XdpLite.cs (z WinForms) w obu wariantach - jak csc.exe z .NET Framework 4.x (C# 5):
# projekt net8.0-windows + EnableWindowsTargeting + LangVersion=5 + Shim.cs zamiast System.Web.Extensions.
# Lapie bledy typu CS1502/CS1503/CS0120 jeszcze na Linuksie/macOS, zanim uzytkownik uruchomi build-lite.bat.
#   bash scripts/litetest/compile.sh      (wymaga .NET 8 SDK: dotnet w PATH)
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
T="${TMPDIR:-/tmp}/xdp-lite-compile"
export DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1
rm -rf "$T"; mkdir -p "$T"
cat > "$T/cc.csproj" <<X
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>WinExe</OutputType><TargetFramework>net8.0-windows</TargetFramework><UseWindowsForms>true</UseWindowsForms>
    <EnableWindowsTargeting>true</EnableWindowsTargeting><LangVersion>5</LangVersion><ImplicitUsings>disable</ImplicitUsings>
    <Nullable>disable</Nullable><NoWarn>CA1416;CS0618;SYSLIB0001;WFO1000</NoWarn><EnableDefaultCompileItems>false</EnableDefaultCompileItems>
  </PropertyGroup>
  <ItemGroup><Compile Include="$ROOT/lite/XdpLite.cs" /><Compile Include="$HERE/Shim.cs" /></ItemGroup>
</Project>
X
# 1.12.0: cztery warianty - LITE / MINI (xdelta3 + zastosowanie HDiffPatch) oraz HDIFF / HDIFF_MINI (osobny program: tylko HDiffPatch, /define:HDIFF)
for V in LITE MINI HDIFF HDIFF_MINI; do
  EXTRA=""
  [ "$V" == "MINI" ] && EXTRA="-p:DefineConstants=APPLY_ONLY"
  [ "$V" == "HDIFF" ] && EXTRA="-p:DefineConstants=HDIFF"
  [ "$V" == "HDIFF_MINI" ] && EXTRA="-p:DefineConstants=APPLY_ONLY%3BHDIFF"
  OUT="$(cd "$T" && dotnet build -c Release -o "out-$V" $EXTRA 2>&1 | grep -E "error|warning|Build succeeded" | sort -u || true)"
  echo "$OUT" | grep -q "Build succeeded" && ! echo "$OUT" | grep -qE "error|warning CS" || { echo "BLAD KOMPILACJI ($V):"; echo "$OUT"; exit 1; }
  echo "  ok  - kompilacja C# 5: $V"
done
