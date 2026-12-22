#!/usr/bin/env bash
# Test silnika wersji Lite (lite/XdpLite.cs) pod Linuksem/macOS: .NET 8 SDK + xdelta3 (XDELTA3_PATH albo w PATH).
# Kompiluje tylko klase Engine (bez WinForms) w trybie C# 5 i porownuje wyniki bajt-w-bajt z folderem zmodyfikowanym.
#   XDELTA3_PATH=/sciezka/xdelta3 bash scripts/litetest/run.sh
set -euo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
T="${TMPDIR:-/tmp}/xdp-lite-test"
XD="${XDELTA3_PATH:-$(command -v xdelta3)}"
export XDELTA3_PATH="$XD" XDP_XDELTA3="$XD" DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1

W="$T/engine"; mkdir -p "$W"
awk '/interfejs ───/{exit} {print}' "$ROOT/lite/XdpLite.cs" | grep -v "System.Windows.Forms\|System.Drawing" > "$W/Engine.cs"
echo "}" >> "$W/Engine.cs"
cp "$HERE/Shim.cs" "$HERE/Test.cs" "$W/"
cat > "$W/engine.csproj" <<'X'
<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup><OutputType>Exe</OutputType><TargetFramework>net8.0</TargetFramework><LangVersion>5</LangVersion><ImplicitUsings>disable</ImplicitUsings><Nullable>disable</Nullable><StartupObject>XdpLite.TestMain</StartupObject><NoWarn>CA1416</NoWarn></PropertyGroup>
</Project>
X
(cd "$W" && dotnet build -c Release -o "$W/out" 2>&1 | grep -E "error|Build succeeded" | sort -u)

node "$HERE/gen.cjs" "$T/fx"
FX="$T/fx"; M="$FX/mod/MojaGra"; RUN="dotnet $W/out/engine.dll"
fail() { echo "BLAD TESTU: $1"; exit 1; }

echo "> nowy folder"
rm -rf "$FX/out"; (cd "$T" && $RUN "$FX/patch.xdp" "$FX/orig" "$FX/out" folder | tail -3)
for f in romfs/bin/appli/x.arc romfs/bin/same.bin romfs/bin/zażółć.dat exefs/main.npdm; do
  cmp "$FX/out/MojaGra/$f" "$M/$f" || fail "$f"; echo "  ok  - $f"
done
[ ! -e "$FX/out/MojaGra/bin" ] || fail "powstal folder bin/ obok romfs/"

echo "> w miejscu + kopia zapasowa"
rm -rf "$FX/ip"; cp -r "$FX/orig" "$FX/ip"; (cd "$T" && $RUN "$FX/patch.xdp" "$FX/ip" x inplace | tail -1)
cmp "$FX/ip/bin/appli/x.arc" "$M/romfs/bin/appli/x.arc" || fail "inplace"; echo "  ok  - plik zalatany w miejscu"
ls "$FX/ip/_xdp_backup"/*/bin/appli/x.arc >/dev/null || fail "brak backupu"; echo "  ok  - backup"

echo "> folder wyjsciowy wewnatrz folderu glownego (dwa uruchomienia, bez dubli)"
rm -rf "$FX/o2"; cp -r "$FX/orig" "$FX/o2"
for i in 1 2; do (cd "$T" && $RUN "$FX/patch.xdp" "$FX/o2" "$FX/o2/out" folder | tail -1 | grep -q "failed=0 ") || fail "uruchomienie $i"; done
echo "  ok  - 2 uruchomienia"
echo "> samodzielny patcher .exe (stopka zgodna z rdzeniem Node)"
XDP_LITE_STUB="$T/fake-stub.exe" node -e "
const fs=require('fs');const core=require('$ROOT/electron/core/index.cjs');
fs.writeFileSync('$T/fake-stub.exe',Buffer.concat([Buffer.from('MZ'),Buffer.alloc(4000,7)]));
core.exe.makeExe({patchFile:'$FX/patch.xdp',outFile:'$T/node.exe'}).then(()=>process.exit(0),e=>{console.error(e);process.exit(1)});"
rm -f "$T/lite.exe"
(cd "$T" && $RUN --selfcheck "$T/node.exe" "$FX/patch.xdp" "$T/lite.exe" | tail -1 | grep -q "SELFCHECK ok") || fail "stopka .exe (Lite czyta plik z Node albo odwrotnie)"
node -e "
const core=require('$ROOT/electron/core/index.cjs');
core.exe.readFooter('$T/lite.exe').then(f=>{if(!f||f.payloadLen!==require('fs').statSync('$FX/patch.xdp').size)process.exit(1)},()=>process.exit(1));" || fail "Node nie czyta stopki z pliku zrobionego przez Lite"
echo "  ok  - stopka .exe: Node <-> Lite"
echo "WSZYSTKIE TESTY LITE OK"
