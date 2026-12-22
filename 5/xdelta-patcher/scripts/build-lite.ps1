# Budowanie wersji MINIMALISTYCZNEJ (Lite) - tylko stosowanie patchy .xdp.
# NIE wymaga Node.js ani npm: potrzebny jest tylko Windows (csc.exe z .NET Framework 4.x) i internet
# przy pierwszym uruchomieniu (pobranie xdelta3.exe). Uruchamiane przez build-lite.bat / build.bat.
#
# UWAGA (dla edytujacych): plik ma byc ASCII (PowerShell 5.1 czyta pliki bez BOM jako ANSI),
# a do csc.exe przekazujemy SCIEZKI WZGLEDNE bez spacji - dzieki temu nie ma problemow z cudzyslowami
# (przyczyna bledu CS1566: /resource:"plik,nazwa" w cudzyslowie jest czytany jako jedna sciezka).

$ErrorActionPreference = 'Stop'
$XdeltaVersion = '3.3.0'
$XdeltaUrl = "https://github.com/jmacd/xdelta/releases/download/v$XdeltaVersion/xdelta3-$XdeltaVersion-windows-x86_64.zip"

function Fail([string]$msg) {
    Write-Host ''
    Write-Host "[BLAD] $msg" -ForegroundColor Red
    exit 1
}

try {
    $root = Split-Path -Parent $PSScriptRoot
    Set-Location -LiteralPath $root
    [Environment]::CurrentDirectory = $root

    # --- wersja programu z package.json (bez Node.js) ---
    $ver = '1.0.0'
    if (Test-Path 'package.json') {
        try {
            $pj = Get-Content -Raw -Encoding UTF8 'package.json' | ConvertFrom-Json
            if ($pj.version -match '^\d+\.\d+\.\d+') { $ver = $Matches[0] }
        } catch { }
    }
    Write-Host "[Lite] Wersja programu: $ver"

    if (-not (Test-Path 'lite\XdpLite.cs')) { Fail 'Brak pliku lite\XdpLite.cs' }

    # --- xdelta3.exe ---
    $exe = 'bin\xdelta3.exe'
    $marker = 'bin\xdelta3.version'
    $have = ''
    if (Test-Path $marker) { $have = (Get-Content -Raw $marker).Trim() }
    $haveExe = (Test-Path $exe) -and ((Get-Item $exe).Length -gt 100000)
    if ($haveExe -and $have -eq $XdeltaVersion) {
        Write-Host "[xdelta] bin\xdelta3.exe ($XdeltaVersion) juz istnieje - pomijam pobieranie."
    } else {
        Write-Host "[xdelta] Pobieranie xdelta3 $XdeltaVersion (Windows x86_64) ..."
        try {
            [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
            New-Item -ItemType Directory -Force -Path 'bin' | Out-Null
            $zip = Join-Path ([IO.Path]::GetTempPath()) ('xdelta3-' + [Guid]::NewGuid().ToString('N') + '.zip')
            (New-Object Net.WebClient).DownloadFile($XdeltaUrl, $zip)
            Add-Type -AssemblyName System.IO.Compression.FileSystem
            $za = [IO.Compression.ZipFile]::OpenRead($zip)
            try {
                $entry = $za.Entries | Where-Object { $_.FullName -match '(^|/)xdelta3\.exe$' } | Select-Object -First 1
                if (-not $entry) { throw 'W archiwum nie znaleziono xdelta3.exe' }
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $root $exe), $true)
            } finally { $za.Dispose() }
            Remove-Item -Force $zip -ErrorAction SilentlyContinue
            if ((Get-Item $exe).Length -lt 100000) { throw 'Pobrany plik jest za maly' }
            Set-Content -Path $marker -Value $XdeltaVersion -Encoding ASCII
            Write-Host ('[xdelta] Zapisano bin\xdelta3.exe (' + [int]((Get-Item $exe).Length / 1024) + ' KB)')
        } catch {
            if ($haveExe) {
                Write-Host ('[xdelta] Nie udalo sie pobrac (' + $_.Exception.Message + ') - uzywam istniejacego bin\xdelta3.exe') -ForegroundColor Yellow
            } else {
                Fail ('Nie udalo sie pobrac xdelta3.exe: ' + $_.Exception.Message + "`n       Pobierz recznie: $XdeltaUrl`n       i zapisz xdelta3.exe jako bin\xdelta3.exe")
            }
        }
    }

    # --- kompilator csc.exe (czesc Windowsa) ---
    $csc = $null
    foreach ($c in @("$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe", "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe")) {
        if (Test-Path $c) { $csc = $c; break }
    }
    if (-not $csc) { Fail 'Nie znaleziono csc.exe (kompilator .NET Framework 4.x). Powinien byc w %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\' }
    Write-Host "[Lite] Kompilator: $csc"

    # --- AssemblyInfo ---
    New-Item -ItemType Directory -Force -Path 'lite\obj', 'release' | Out-Null
    $asm = 'lite\obj\AssemblyInfo.g.cs'
    $asmText = @(
        'using System.Reflection;',
        '[assembly: AssemblyTitle("XDelta Patcher Lite")]',
        "[assembly: AssemblyVersion(""$ver.0"")]",
        "[assembly: AssemblyFileVersion(""$ver.0"")]"
    )
    Set-Content -Path $asm -Value $asmText -Encoding ASCII

    $out = "release\XDelta-Patcher-Lite-$ver.exe"
    $log = 'lite\obj\csc.log'
    if (Test-Path $out) { Remove-Item -Force $out }

    $cscArgs = @(
        '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', '/codepage:65001',
        "/out:$out",
        '/resource:bin\xdelta3.exe,xdelta3.exe',
        '/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
        '/r:System.Web.Extensions.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll'
    )
    if (Test-Path 'lite\icon.ico') { $cscArgs += '/win32icon:lite\icon.ico' }
    $cscArgs += 'lite\XdpLite.cs'
    $cscArgs += $asm

    Write-Host '[Lite] Kompilacja ...'
    $ErrorActionPreference = 'Continue'
    $output = & $csc @cscArgs 2>&1 | ForEach-Object { $_.ToString() }
    $code = $LASTEXITCODE
    $ErrorActionPreference = 'Stop'
    $output | Set-Content -Path $log -Encoding UTF8

    if (($code -ne 0) -or (-not (Test-Path $out))) {
        Write-Host ''
        Write-Host '[BLAD] Kompilacja wersji Lite nie powiodla sie. Komunikaty kompilatora:' -ForegroundColor Red
        Write-Host '------------------------------------------------------------'
        $output | ForEach-Object { Write-Host $_ }
        Write-Host '------------------------------------------------------------'
        Write-Host "Pelny log zapisano w: $log"
        exit 1
    }
    # kopia jako wzorzec samodzielnych patcherow (.exe z wbudowanym patchem) - uzywa jej pelna wersja (Buduj patch)
    try { Copy-Item -Force $out 'bin\XdpLite.exe' } catch { Write-Host ('[Lite] Nie skopiowano do bin\XdpLite.exe: ' + $_.Exception.Message) -ForegroundColor Yellow }
    $size = (Get-Item $out).Length
    Write-Host ''
    Write-Host ("[Lite] OK: $out  -  " + [int]($size / 1024) + ' KB') -ForegroundColor Green
    exit 0
} catch {
    Fail ('Nieoczekiwany blad: ' + $_.Exception.Message)
}
