param(
    [string]$Version = "9.7.0"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $root "release\v$Version"
$stageDir = Join-Path $outDir "TVGuard-AllInOne-Setup-v$Version"
$zipPath = Join-Path $outDir "TVGuard-AllInOne-Setup-v$Version.zip"

if (Test-Path $stageDir) { Remove-Item $stageDir -Recurse -Force }
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null

Write-Host "[1/4] Staging 1-Click Setup Tool, Scripts, Rules & Visual Guides (zero private data)..." -ForegroundColor Cyan

# Root launcher & legal/docs
foreach ($f in @("TVGuard-Setup.bat", "README.md", "HUONG_DAN_TRUC_QUAN.md", "LICENSE", "PRIVACY_POLICY.md")) {
    $srcFile = Join-Path $root $f
    if (Test-Path $srcFile) { Copy-Item $srcFile $stageDir -Force }
}

# Setup tool (clean, no bundled secrets)
Copy-Item (Join-Path $root "setup-tool") (Join-Path $stageDir "setup-tool") -Recurse -Force
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "setup-tool\apk") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "setup-tool\adb") | Out-Null

# Sanitized visual images & locale packs
Copy-Item (Join-Path $root "docs") (Join-Path $stageDir "docs") -Recurse -Force
Copy-Item (Join-Path $root "locales") (Join-Path $stageDir "locales") -Recurse -Force

# Clean Firebase rules & Tablet/TCL helper scripts
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "firebase") | Out-Null
Copy-Item (Join-Path $root "firebase\database.rules.json") (Join-Path $stageDir "firebase\database.rules.json") -Force
New-Item -ItemType Directory -Force -Path (Join-Path $stageDir "scripts") | Out-Null
foreach ($s in @("setup-tablet.ps1", "deploy-tcl.ps1")) {
    $sp = Join-Path $root "scripts\$s"
    if (Test-Path $sp) { Copy-Item $sp (Join-Path $stageDir "scripts\$s") -Force }
}

# Include platform-tools adb binaries if present so Windows users don't have to install ADB
$adbCandidates = @(
    "$env:LOCALAPPDATA\Android\Sdk\platform-tools",
    "C:\platform-tools"
)
foreach ($dir in $adbCandidates) {
    if (Test-Path (Join-Path $dir "adb.exe")) {
        foreach ($bin in @("adb.exe", "AdbWinApi.dll", "AdbWinUsbApi.dll")) {
            $bf = Join-Path $dir $bin
            if (Test-Path $bf) { Copy-Item $bf (Join-Path $stageDir "setup-tool\adb\$bin") -Force }
        }
        Write-Host "   + Bundled ADB Platform Tools from $dir" -ForegroundColor Gray
        break
    }
}

# Bundle clean community APK if built in release/v$Version/
$communityApk = Join-Path $outDir "TVGuard-v$Version-community-release.apk"
if (Test-Path $communityApk) {
    Copy-Item $communityApk (Join-Path $stageDir "setup-tool\apk\TVGuard-v$Version-community-release.apk") -Force
    Write-Host "   + Bundled clean community APK: TVGuard-v$Version-community-release.apk" -ForegroundColor Green
} else {
    @"
Đặt file TVGuard-*-release.apk vào thư mục này rồi nhấp đúp TVGuard-Setup.bat ở thư mục gốc.
"@ | Set-Content -Path (Join-Path $stageDir "setup-tool\apk\DAT_FILE_APK_VAO_DAY.txt") -Encoding UTF8
}

Write-Host "[2/4] Verifying zero personal files leaked into bundle..." -ForegroundColor Cyan
$forbidden = Get-ChildItem $stageDir -Recurse -Include "*.keystore","*keystore.properties*","*.env","*default-dad*","*default-mom*","*firebase_config*",".firebaserc" -ErrorAction SilentlyContinue
if ($forbidden) {
    throw "ABORTED: Found private file in release bundle: $($forbidden.FullName -join ', ')"
}

Write-Host "[3/4] Creating clean ZIP archive: $zipPath ..." -ForegroundColor Cyan
Compress-Archive -Path "$stageDir\*" -DestinationPath $zipPath -Force
Remove-Item $stageDir -Recurse -Force

$zipInfo = Get-Item $zipPath
$hash = (Get-FileHash $zipPath -Algorithm SHA256).Hash
Write-Host "[4/4] DONE! Bundle: $($zipInfo.Name) ($([math]::Round($zipInfo.Length / 1MB, 2)) MB)" -ForegroundColor Green
Write-Host "      SHA-256: $hash" -ForegroundColor Gray
