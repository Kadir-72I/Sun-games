# Sun Games — Windows 11 Kapali Paket (Sifir Kurulum) Tasinabilir ZIP Olusturucu
$ErrorActionPreference = "Stop"

$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "  SUN GAMES — WINDOWS 11 KAPALI PAKET ZIP OLUSTURUCU" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Cyan
Write-Host "Proje Dizini: $ProjectRoot" -ForegroundColor Gray
Write-Host ""

# 0. Yeni uretilen 6 AAA oyun kapagini public/covers/ klasorune otomatik kopyala
Write-Host "[0/7] Yeni oyun kapaklari public/covers/ klasorune senkronize ediliyor..." -ForegroundColor Yellow
$CoversDest = Join-Path $ProjectRoot "public\covers"
if (-not (Test-Path $CoversDest)) {
    New-Item -ItemType Directory -Path $CoversDest -Force | Out-Null
}
$ArtifactDir = "C:\Users\abdul\.gemini\antigravity\brain\5921c7ae-4a93-4e9e-903d-ddbae4c4e11a"
$CoverMap = @{
    "cover_sun_monopoly_1797972801897.jpg" = "sun-monopoly.jpg"
    "cover_among_sun_1797972803434.jpg"    = "among-sun.jpg"
    "cover_buckshot_1797972802573.jpg"     = "buckshot-roulette.jpg"
    "cover_sun_brawl_1797972805396.jpg"    = "sun-brawl.jpg"
    "cover_imperium_1797972796295.jpg"     = "imperium-ages.jpg"
    "cover_solaris_1797972794799.jpg"      = "solaris-eclipse.jpg"
}
$SyncedCount = 0
foreach ($entry in $CoverMap.GetEnumerator()) {
    $SrcFile = Join-Path $ArtifactDir $entry.Key
    $DstFile = Join-Path $CoversDest $entry.Value
    if (Test-Path $SrcFile) {
        Copy-Item -Path $SrcFile -Destination $DstFile -Force
        $SyncedCount++
    }
}
Write-Host "      -> $SyncedCount / 6 yeni oyun kapagi guncellendi!" -ForegroundColor Green

# 1. Node.exe konumunu dogrula
$NodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
if (-not $NodeCmd) {
    Write-Host "[HATA] node.exe bulunamadi! Lutfen Node.js kurulu bir ortamda calistirin." -ForegroundColor Red
    exit 1
}
$NodeExe = $NodeCmd.Source
Write-Host "[1/7] Calisma motoru bulundu: $NodeExe" -ForegroundColor Green

# 2. TypeScript kontrolu + Birim testler + Vite build
Write-Host "[2/7] TypeScript tip kontrolu yapiliyor..." -ForegroundColor Yellow
& $NodeExe (Join-Path $ProjectRoot "node_modules\typescript\bin\tsc") --noEmit
if ($LASTEXITCODE -ne 0) {
    Write-Host "[HATA] TypeScript derleme hatasi bulundu!" -ForegroundColor Red
    exit $LASTEXITCODE
}

Write-Host "[3/7] Birim testler calistiriliyor..." -ForegroundColor Yellow
& npm.cmd test
if ($LASTEXITCODE -ne 0) {
    Write-Host "[HATA] Birim testlerden biri basarisiz oldu!" -ForegroundColor Red
    exit $LASTEXITCODE
}

Write-Host "[4/7] Vite uretim derlemesi olusturuluyor..." -ForegroundColor Yellow
& $NodeExe (Join-Path $ProjectRoot "node_modules\vite\bin\vite.js") build
if ($LASTEXITCODE -ne 0) {
    Write-Host "[HATA] Vite build basarisiz oldu!" -ForegroundColor Red
    exit $LASTEXITCODE
}

$DistSrc = Join-Path $ProjectRoot "dist"
if (-not (Test-Path (Join-Path $DistSrc "index.html"))) {
    Write-Host "[HATA] dist/index.html olusturulamadi!" -ForegroundColor Red
    exit 1
}

# 3. Ultra-temiz kapali kaynak cikti klasorunu hazirla (sadece kokte 2 dosya + data/ icinde 3 binary!)
$ReleaseDir = Join-Path $ProjectRoot "release"
$StageDir   = Join-Path $ReleaseDir "SunGames"
$DataDir    = Join-Path $StageDir "data"
$ZipPath    = Join-Path $ProjectRoot "SunGames-Windows11-Portable.zip"

if (Test-Path $StageDir) {
    Remove-Item -Path $StageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $DataDir -Force | Out-Null

# 4. Sunucuyu minify + tek dosya (data/engine.cjs) olarak derle & TUM dist/ icerigini tek binary data/game.pak dosyasina paketle!
Write-Host "[5/7] Kapali paket (data/game.pak + sikistirilmis motor) olusturuluyor..." -ForegroundColor Yellow
$OutServerCjs = Join-Path $DataDir "engine.cjs"
$OutPakFile   = Join-Path $DataDir "game.pak"

$BundleAndPackScript = @'
const fs = require('fs');
const path = require('path');
const esbuild = require('./node_modules/esbuild');

const outEngine = process.argv[1];
const distDir = process.argv[2];
const outPak = process.argv[3];

// 1) Minified, comment-free, zero-sourcemap single-file server engine
esbuild.buildSync({
  entryPoints: ['server/standalone.ts'],
  bundle: true,
  minify: true,
  legalComments: 'none',
  sourcemap: false,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: outEngine,
  external: ['bufferutil', 'utf-8-validate'],
  logLevel: 'warning',
});

// 2) Pack ALL dist/ assets (HTML, JS, CSS, 3D GLB models, covers) into ONE scrambled SUNPAK01 binary!
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.wasm': 'application/wasm',
};

const PAK_KEY = [0x53, 0x75, 0x6e, 0x47, 0x61, 0x6d, 0x65, 0x73, 0x2d, 0x50, 0x41, 0x4b, 0x32, 0x30, 0x32, 0x36];

const files = [];
function walk(dir, relBase) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    const rel = relBase ? `${relBase}/${ent.name}` : ent.name;
    if (ent.isDirectory()) {
      walk(full, rel);
    } else if (!ent.name.endsWith('.map')) {
      const ext = path.extname(ent.name).toLowerCase();
      files.push({
        url: '/' + rel.replace(/\\/g, '/'),
        full,
        mime: MIME[ext] || 'application/octet-stream',
        buf: fs.readFileSync(full),
      });
    }
  }
}
walk(distDir, '');

// Build scrambled payload buffers first so we know exact lengths
const indexObj = {};
const payloads = [];
for (const f of files) {
  const b = Buffer.from(f.buf);
  for (let i = 0; i < b.length; i++) {
    b[i] ^= PAK_KEY[i & 15] ^ ((i * 13) & 0xff);
  }
  payloads.push({ url: f.url, mime: f.mime, buf: b });
}

// Compute index with exact fixed-point byte offsets (guaranteed exact alignment!)
let offsetBase = 12;
let rawIdxStr = '';
for (let pass = 0; pass < 8; pass++) {
  let cursor = offsetBase;
  for (const p of payloads) {
    indexObj[p.url] = { o: cursor, s: p.buf.length, m: p.mime };
    cursor += p.buf.length;
  }
  rawIdxStr = JSON.stringify(indexObj);
  const nextBase = 12 + Buffer.byteLength(rawIdxStr, 'utf8');
  if (nextBase === offsetBase) break;
  offsetBase = nextBase;
}
const padNeeded = offsetBase - (12 + Buffer.byteLength(rawIdxStr, 'utf8'));
if (padNeeded > 0) rawIdxStr += ' '.repeat(padNeeded);

const indexBuf = Buffer.from(rawIdxStr, 'utf8');
for (let i = 0; i < indexBuf.length; i++) {
  indexBuf[i] ^= PAK_KEY[i & 15] ^ ((i * 7) & 0xff);
}

const header = Buffer.alloc(12);
header.write('SUNPAK01', 0, 8, 'ascii');
header.writeUInt32LE(indexBuf.length, 8);

const outFd = fs.openSync(outPak, 'w');
fs.writeSync(outFd, header);
fs.writeSync(outFd, indexBuf);
for (const p of payloads) {
  fs.writeSync(outFd, p.buf);
}
fs.closeSync(outFd);
console.log(`      -> ${payloads.length} oyun dosyasi tek kapali pakete (data/game.pak) sikistirildi!`);
'@

& $NodeExe --input-type=commonjs -e $BundleAndPackScript $OutServerCjs $DistSrc $OutPakFile
if ($LASTEXITCODE -ne 0) {
    Write-Host "[HATA] Kapali paketleme basarisiz oldu!" -ForegroundColor Red
    exit $LASTEXITCODE
}

# Imzali Node.exe dosyasini data/runtime.exe olarak kopyala (sifir kurulum, sifir antivirus uyarisi!)
Copy-Item -Path $NodeExe -Destination (Join-Path $DataDir "runtime.exe") -Force

# 5. Kok dizinde SADECE SunGames.bat ve BENI-OKU.txt olustur (tertemiz klasor!)
Write-Host "[6/7] Tek tikla baslatici (SunGames.bat) hazirlaniyor..." -ForegroundColor Yellow
$LauncherBat = @'
@echo off
chcp 65001 >nul
title Sun Games
cd /d "%~dp0"

set "SUN_AUTO_OPEN=1"
set "SUN_PAK_FILE=%~dp0data\game.pak"
set "PORT=5173"

echo.
echo  ============================================================
echo    SUN GAMES BASLATILIYOR...
echo    Tarayiciniz otomatik olarak http://localhost:5173
echo    adresinde acilacaktir.
echo  ============================================================
echo.

if not exist "%~dp0data\runtime.exe" (
    echo  [HATA] Lutfen once ZIP dosyasini bir klasore cikarin ^(Tumunu Ayikla^).
    pause
    exit /b 1
)

"%~dp0data\runtime.exe" "%~dp0data\engine.cjs"
if errorlevel 1 (
    echo.
    echo  Sun Games beklenmeyen bir hata ile kapandi.
    pause
)
'@
Set-Content -Path (Join-Path $StageDir "SunGames.bat") -Value $LauncherBat -Encoding ASCII

$ReadmeTxt = @'
============================================================
  SUN GAMES — WINDOWS 11 TASINABILIR SURUM (SIFIR KURULUM)
============================================================

NASIL OYNANIR?
1. ZIP dosyasina sag tiklayip "Tumunu Ayikla..." (Extract All)
   ile herhangi bir klasore cikarin.
2. "SunGames" klasorundeki "SunGames.bat" dosyasina cift tiklayin.
3. Varsayilan tarayiciniz otomatik olarak http://localhost:5173
   adresinde oyunu acacaktir!

NOTLAR:
- Hicbir kurulum veya Node.js gerekmez.
- Oyun oynarken acilan siyah pencereyi acik birakin; bitince kapatin.
- "data" klasorunu silmeyin (tum oyun varliklari kapali pakettedir).
============================================================
'@
Set-Content -Path (Join-Path $StageDir "BENI-OKU.txt") -Value $ReadmeTxt -Encoding UTF8

# 6. ZIP arsivini olustur (icinde tertemiz SunGames/ klasoru: sadece SunGames.bat, BENI-OKU.txt ve data/!)
Write-Host "[7/7] SunGames-Windows11-Portable.zip olusturuluyor..." -ForegroundColor Yellow
if (Test-Path $ZipPath) {
    Remove-Item -Path $ZipPath -Force
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $StageDir,
    $ZipPath,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $true
)

$ZipInfo = Get-Item $ZipPath
$SizeMB = [Math]::Round($ZipInfo.Length / 1MB, 2)

Write-Host ""
Write-Host "============================================================" -ForegroundColor Green
Write-Host "  BASARILI! KAPALI PAKET WINDOWS 11 ZIP HAZIR!" -ForegroundColor Green
Write-Host "  Dosya   : $ZipPath" -ForegroundColor White
Write-Host "  Boyut   : $SizeMB MB" -ForegroundColor White
Write-Host "  Icerik  : SunGames\SunGames.bat + BENI-OKU.txt + data\(3 kapali dosya)" -ForegroundColor Cyan
Write-Host "============================================================" -ForegroundColor Green
Write-Host ""

Start-Process explorer.exe -ArgumentList "/select,`"$ZipPath`""
