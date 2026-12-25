# Budowanie wersji LITE programu (WinForms, jeden plik lite\XdpLite.cs) - NIE wymaga Node.js ani npm.
# Potrzebny jest tylko Windows (csc.exe z .NET Framework 4.x) i internet przy pierwszym uruchomieniu
# (pobranie xdelta3.exe oraz HDiffPatch: hdiffz.exe + hpatchz.exe).
# Uruchamiane przez build.bat / build-lite.bat / build-hdiff.bat:
#
#   -Variant lite    LITE            : stosowanie + BUDOWANIE patchy, WYBOR SILNIKA w oknie (xdelta3 / HDiffPatch) -> release\XDelta-Patcher-Lite-<wersja>.exe (+ bin\XdpLite.exe)
#   -Variant mini    LITE MINI       : tylko STOSOWANIE patchy (APPLY_ONLY), oba silniki (silnik rozpoznawany z patcha) -> release\XDelta-Patcher-Mini-<wersja>.exe (+ bin\XdpApply.exe)
#   -Variant both    obie powyzsze (domyslnie)
#   -Variant hlite   HDIFF LITE      : osobny program, silnik WYLACZNIE HDiffPatch (/define:HDIFF) -> release\HDiff-Patcher-Lite-<wersja>.exe (+ bin\HdiffLite.exe)
#   -Variant hmini   HDIFF MINI      : j.w., tylko stosowanie (HDIFF;APPLY_ONLY)                   -> release\HDiff-Patcher-Mini-<wersja>.exe (+ bin\HdiffApply.exe)
#   -Variant hdiff   hlite + hmini
#   -Variant all     wszystkie cztery
#   -Variant stub    tylko wzorzec samodzielnych patcherow: Mini -> bin\XdpApply.exe (bez pliku w release\) - uzywa go pelna wersja
#   -Variant hstub   tylko wzorzec HdiffApply.exe (HDIFF;APPLY_ONLY) - uzywa go wydanie "hdiff" pelnej wersji
#
# UWAGA (dla edytujacych): plik ma byc ASCII (PowerShell 5.1 czyta pliki bez BOM jako ANSI),
# a do csc.exe przekazujemy SCIEZKI WZGLEDNE bez spacji - dzieki temu nie ma problemow z cudzyslowami
# (przyczyna bledu CS1566: /resource:"plik,nazwa" w cudzyslowie jest czytany jako jedna sciezka).

param(
    [ValidateSet('lite', 'mini', 'both', 'hlite', 'hmini', 'hdiff', 'all', 'stub', 'hstub')]
    [string]$Variant = 'both'
)

$ErrorActionPreference = 'Stop'
$XdeltaVersion = '3.3.0'
$XdeltaUrl = "https://github.com/jmacd/xdelta/releases/download/v$XdeltaVersion/xdelta3-$XdeltaVersion-windows-x86_64.zip"
$HdiffVersion = '5.1.3'
$HdiffUrl = "https://github.com/sisong/HDiffPatch/releases/download/v$HdiffVersion/hdiffpatch_v${HdiffVersion}_bin_windows64.zip"

function Fail([string]$msg) {
    Write-Host ''
    Write-Host "[BLAD] $msg" -ForegroundColor Red
    exit 1
}

# ikona EXE: lite\icon.ico (w repozytorium). Gdy jej brak, a jest build\icon.png - generujemy ja (PNG w ICO: 256/48/32/24/16) przez System.Drawing
function Ensure-Icon {
    if (Test-Path 'lite\icon.ico') { return }
    if (-not (Test-Path 'build\icon.png')) { Write-Host '[Lite] UWAGA: brak lite\icon.ico i build\icon.png - EXE bedzie bez ikony.' -ForegroundColor Yellow; return }
    try {
        Add-Type -AssemblyName System.Drawing
        $src = [System.Drawing.Image]::FromFile((Resolve-Path 'build\icon.png').Path)
        $sizes = @(256, 48, 32, 24, 16)
        $frames = @()
        foreach ($sz in $sizes) {
            $bmp = New-Object System.Drawing.Bitmap $sz, $sz, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
            $g = [System.Drawing.Graphics]::FromImage($bmp)
            $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
            $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
            $g.DrawImage($src, 0, 0, $sz, $sz)
            $g.Dispose()
            $ms = New-Object System.IO.MemoryStream
            $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
            $bmp.Dispose()
            $frames += , $ms.ToArray()
            $ms.Dispose()
        }
        $src.Dispose()
        $out = New-Object System.IO.MemoryStream
        $bw = New-Object System.IO.BinaryWriter $out
        $bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$sizes.Count)
        $offset = 6 + 16 * $sizes.Count
        for ($i = 0; $i -lt $sizes.Count; $i++) {
            $sz = $sizes[$i]
            $dim = 0
            if ($sz -lt 256) { $dim = $sz }
            $bw.Write([Byte]$dim); $bw.Write([Byte]$dim); $bw.Write([Byte]0); $bw.Write([Byte]0)
            $bw.Write([UInt16]1); $bw.Write([UInt16]32)
            $bw.Write([UInt32]$frames[$i].Length); $bw.Write([UInt32]$offset)
            $offset += $frames[$i].Length
        }
        foreach ($f in $frames) { $bw.Write($f) }
        $bw.Flush()
        [System.IO.File]::WriteAllBytes((Join-Path (Get-Location).Path 'lite\icon.ico'), $out.ToArray())
        Write-Host '[Lite] Wygenerowano lite\icon.ico z build\icon.png'
    } catch {
        Write-Host ('[Lite] UWAGA: nie udalo sie wygenerowac ikony: ' + $_.Exception.Message) -ForegroundColor Yellow
    }
}

# kompilacja jednego wariantu: $name = lite | mini | hlite | hmini ; $toRelease = czy zapisac plik w release\
function Build-One([string]$name, [bool]$toRelease, [string]$csc, [string]$ver) {
    $isMini = ($name -eq 'mini' -or $name -eq 'hmini')
    $isH = ($name -eq 'hlite' -or $name -eq 'hmini')
    $title = 'XDelta Patcher Lite'
    $label = 'LITE (stosowanie + budowanie, silnik do wyboru)'
    $stubName = 'bin\XdpLite.exe'
    $out = "release\XDelta-Patcher-Lite-$ver.exe"
    if ($name -eq 'mini') {
        $title = 'XDelta Patcher Mini'
        $label = 'LITE MINI (tylko stosowanie, oba silniki)'
        $stubName = 'bin\XdpApply.exe'
        $out = "release\XDelta-Patcher-Mini-$ver.exe"
    }
    if ($name -eq 'hlite') {
        $title = 'HDiff Patcher Lite'
        $label = 'HDIFF LITE (stosowanie + budowanie, tylko HDiffPatch)'
        $stubName = 'bin\HdiffLite.exe'
        $out = "release\HDiff-Patcher-Lite-$ver.exe"
    }
    if ($name -eq 'hmini') {
        $title = 'HDiff Patcher Mini'
        $label = 'HDIFF MINI (tylko stosowanie, tylko HDiffPatch)'
        $stubName = 'bin\HdiffApply.exe'
        $out = "release\HDiff-Patcher-Mini-$ver.exe"
    }
    if (-not $toRelease) { $out = "lite\obj\XdpStub-$name.exe" }

    $asm = "lite\obj\AssemblyInfo.$name.g.cs"
    $asmText = @(
        'using System.Reflection;',
        "[assembly: AssemblyTitle(""$title"")]",
        "[assembly: AssemblyVersion(""$ver.0"")]",
        "[assembly: AssemblyFileVersion(""$ver.0"")]"
    )
    Set-Content -Path $asm -Value $asmText -Encoding ASCII

    $log = "lite\obj\csc-$name.log"
    if (Test-Path $out) { Remove-Item -Force $out }

    $cscArgs = @(
        '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', '/codepage:65001',
        "/out:$out"
    )
    # zasoby osadzone w EXE: wydania XDelta - xdelta3.exe; Lite (budowa) - hdiffz.exe; kazde wydanie - hpatchz.exe (stosowanie delt HDiffPatch)
    if (-not $isH) { $cscArgs += '/resource:bin\xdelta3.exe,xdelta3.exe' }
    if (Test-Path 'bin\hpatchz.exe') { $cscArgs += '/resource:bin\hpatchz.exe,hpatchz.exe' }
    if ((-not $isMini) -and (Test-Path 'bin\hdiffz.exe')) { $cscArgs += '/resource:bin\hdiffz.exe,hdiffz.exe' }
    $cscArgs += @('/r:System.dll', '/r:System.Core.dll', '/r:System.Drawing.dll', '/r:System.Windows.Forms.dll',
        '/r:System.Web.Extensions.dll', '/r:System.IO.Compression.dll', '/r:System.IO.Compression.FileSystem.dll')
    $defs = @()
    if ($isMini) { $defs += 'APPLY_ONLY' }
    if ($isH) { $defs += 'HDIFF' }
    if ($defs.Count -gt 0) { $cscArgs += ('/define:' + ($defs -join ';')) }
    if (Test-Path 'lite\icon.ico') { $cscArgs += '/win32icon:lite\icon.ico' }
    $cscArgs += 'lite\XdpLite.cs'
    $cscArgs += $asm

    Write-Host "[Lite] Kompilacja: $label ..."
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    $output = & $csc @cscArgs 2>&1 | ForEach-Object { $_.ToString() }
    $code = $LASTEXITCODE
    $ErrorActionPreference = $prev
    $output | Set-Content -Path $log -Encoding UTF8

    if (($code -ne 0) -or (-not (Test-Path $out))) {
        Write-Host ''
        Write-Host "[BLAD] Kompilacja wersji $label nie powiodla sie. Komunikaty kompilatora:" -ForegroundColor Red
        Write-Host '------------------------------------------------------------'
        $output | ForEach-Object { Write-Host $_ }
        Write-Host '------------------------------------------------------------'
        Write-Host "Pelny log zapisano w: $log"
        exit 1
    }
    # kopie jako wzorce samodzielnych patcherow (.exe z wbudowanym patchem) - uzywa ich pelna wersja (Buduj patch)
    try { Copy-Item -Force $out $stubName } catch { Write-Host ('[Lite] Nie skopiowano do ' + $stubName + ': ' + $_.Exception.Message) -ForegroundColor Yellow }
    $size = (Get-Item $out).Length
    Write-Host ("[Lite] OK: $out  -  " + [int]($size / 1024) + ' KB') -ForegroundColor Green
}

# HDiffPatch: bin\hdiffz.exe + bin\hpatchz.exe (oficjalne wydanie sisong/HDiffPatch, windows64). $required = czy brak ma przerwac budowe
function Ensure-Hdiff([string]$root, [bool]$required) {
    $marker = 'bin\hdiffpatch.version'
    $want = "$HdiffVersion-windows64"
    $have = ''
    if (Test-Path $marker) {
        $txt = Get-Content -Raw $marker
        if ($txt) { $have = $txt.Trim() }
    }
    $okFiles = $true
    foreach ($n in @('hdiffz.exe', 'hpatchz.exe')) {
        $f = Join-Path 'bin' $n
        if (-not ((Test-Path $f) -and ((Get-Item $f).Length -gt 100000))) { $okFiles = $false }
    }
    if ($okFiles -and $have -eq $want) {
        Write-Host "[hdiffpatch] bin\hdiffz.exe + bin\hpatchz.exe ($HdiffVersion) juz istnieja - pomijam pobieranie."
        return
    }
    Write-Host "[hdiffpatch] Pobieranie HDiffPatch $HdiffVersion (Windows x64) ..."
    try {
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        New-Item -ItemType Directory -Force -Path 'bin' | Out-Null
        $zip = Join-Path ([IO.Path]::GetTempPath()) ('hdiffpatch-' + [Guid]::NewGuid().ToString('N') + '.zip')
        (New-Object Net.WebClient).DownloadFile($HdiffUrl, $zip)
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $za = [IO.Compression.ZipFile]::OpenRead($zip)
        try {
            foreach ($n in @('hdiffz.exe', 'hpatchz.exe')) {
                $entry = $za.Entries | Where-Object { $_.FullName -match ('(^|/)' + [regex]::Escape($n) + '$') } | Select-Object -First 1
                if (-not $entry) { throw "W archiwum nie znaleziono $n" }
                [IO.Compression.ZipFileExtensions]::ExtractToFile($entry, (Join-Path $root (Join-Path 'bin' $n)), $true)
            }
        } finally { $za.Dispose() }
        Remove-Item -Force $zip -ErrorAction SilentlyContinue
        foreach ($n in @('hdiffz.exe', 'hpatchz.exe')) {
            if ((Get-Item (Join-Path 'bin' $n)).Length -lt 100000) { throw "Pobrany plik $n jest za maly" }
        }
        Set-Content -Path $marker -Value $want -Encoding ASCII
        Write-Host '[hdiffpatch] Zapisano bin\hdiffz.exe i bin\hpatchz.exe'
    } catch {
        if ($required) {
            Fail ('Nie udalo sie pobrac HDiffPatch: ' + $_.Exception.Message + "`n       Pobierz recznie: $HdiffUrl`n       i zapisz hdiffz.exe oraz hpatchz.exe w folderze bin\")
        } else {
            Write-Host ('[hdiffpatch] UWAGA: nie udalo sie pobrac HDiffPatch (' + $_.Exception.Message + ') - program powstanie BEZ silnika HDiffPatch (xdelta3 dziala).') -ForegroundColor Yellow
        }
    }
}

try {
    $root = Split-Path -Parent $PSScriptRoot
    Set-Location -LiteralPath $root
    [Environment]::CurrentDirectory = $root

    # --- wersja programu (bez Node.js) ---
    # 1.16.0: zrodlem wersji jest plik VERSION w korzeniu projektu. package.json bywa nadpisany szablonem z wersja 0.0.0
    # (wtedy EXE nazywaly sie ...-0.0.0.exe), wiec jest tylko zapasem i wersja 0.0.0 jest ignorowana.
    $ver = '1.0.0'
    $found = $false
    if ($env:XDP_VERSION -match '^\d+\.\d+\.\d+' -and $Matches[0] -ne '0.0.0') { $ver = $Matches[0]; $found = $true }
    if ((-not $found) -and (Test-Path 'VERSION')) {
        try {
            $vt = (Get-Content -Raw -Encoding UTF8 'VERSION')
            if ($vt -match '\d+\.\d+\.\d+' -and $Matches[0] -ne '0.0.0') { $ver = $Matches[0]; $found = $true }
        } catch { }
    }
    if ((-not $found) -and (Test-Path 'package.json')) {
        try {
            $pj = Get-Content -Raw -Encoding UTF8 'package.json' | ConvertFrom-Json
            if ($pj.version -match '^\d+\.\d+\.\d+' -and $Matches[0] -ne '0.0.0') { $ver = $Matches[0]; $found = $true }
        } catch { }
    }
    if (-not $found) { Write-Host '[Lite] UWAGA: brak poprawnego pliku VERSION - uzywam wersji 1.0.0' -ForegroundColor Yellow }
    Write-Host "[Lite] Wersja programu: $ver   wariant: $Variant"

    if (-not (Test-Path 'lite\XdpLite.cs')) { Fail 'Brak pliku lite\XdpLite.cs' }

    $needX = ($Variant -in @('lite', 'mini', 'both', 'all', 'stub'))
    $needH = ($Variant -in @('hlite', 'hmini', 'hdiff', 'all', 'hstub'))

    # --- xdelta3.exe (tylko wydania XDelta) ---
    if ($needX) {
    $exe = 'bin\xdelta3.exe'
    $marker = 'bin\xdelta3.version'
    $have = ''
    if (Test-Path $marker) {
        $txt = Get-Content -Raw $marker
        if ($txt) { $have = $txt.Trim() }
    }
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
    }

    # --- HDiffPatch (hdiffz.exe + hpatchz.exe) ---
    # wydania HDIFF wymagaja go bezwzglednie; XDelta Lite/Mini probuja (bez niego tez sie zbuduja, ale nie obsluza HDiffPatch)
    Ensure-Hdiff $root $needH

    # --- kompilator csc.exe (czesc Windowsa) ---
    $csc = $null
    foreach ($c in @("$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe", "$env:WINDIR\Microsoft.NET\Framework\v4.0.30319\csc.exe")) {
        if (Test-Path $c) { $csc = $c; break }
    }
    if (-not $csc) { Fail 'Nie znaleziono csc.exe (kompilator .NET Framework 4.x). Powinien byc w %WINDIR%\Microsoft.NET\Framework64\v4.0.30319\' }
    Write-Host "[Lite] Kompilator: $csc"

    New-Item -ItemType Directory -Force -Path 'lite\obj', 'release', 'bin' | Out-Null
    Ensure-Icon

    switch ($Variant) {
        'lite' { Build-One 'lite' $true $csc $ver }
        'mini' { Build-One 'mini' $true $csc $ver }
        'both' { Build-One 'mini' $true $csc $ver; Build-One 'lite' $true $csc $ver }
        'hlite' { Build-One 'hlite' $true $csc $ver }
        'hmini' { Build-One 'hmini' $true $csc $ver }
        'hdiff' { Build-One 'hmini' $true $csc $ver; Build-One 'hlite' $true $csc $ver }
        'all' { Build-One 'mini' $true $csc $ver; Build-One 'lite' $true $csc $ver; Build-One 'hmini' $true $csc $ver; Build-One 'hlite' $true $csc $ver }
        'stub' { Build-One 'mini' $false $csc $ver }
        'hstub' { Build-One 'hmini' $false $csc $ver }
    }
    exit 0
} catch {
    Fail ('Nieoczekiwany blad: ' + $_.Exception.Message)
}
