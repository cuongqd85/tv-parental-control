param(
    [string]$Version = "9.7.0"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$tvAgent = Join-Path $root "tv-agent"
$assetsDir = Join-Path $tvAgent "app\src\main\assets"
$outDir = Join-Path $root "release\v$Version"
$outApk = Join-Path $outDir "TVGuard-v$Version-community-release.apk"

$gradleBat = @(
    "C:\Users\cuong\.gradle\wrapper\dists\gradle-9.3.1-bin\gradle-9.3.1\bin\gradle.bat",
    (Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists" -Recurse -Filter "gradle.bat" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName)
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $gradleBat) {
    throw "Gradle (>= 9.3.1) not found under $env:USERPROFILE\.gradle\wrapper\dists"
}

$jdkCandidates = @(
    "$env:LOCALAPPDATA\Android\jdk-17",
    "C:\Users\cuong\AppData\Local\ai-chat-jdk17\jdk-17.0.21.1+2",
    "C:\Users\cuong\.gemini\antigravity\scratch\jdk",
    $env:JAVA_HOME
)
$javaHome = $jdkCandidates | Where-Object { $_ -and (Test-Path (Join-Path $_ "bin\java.exe")) } | Select-Object -First 1
if (-not $javaHome) { throw "No JDK 17 found" }

$privateAssets = @("firebase_config.json", "default_dad_portrait.jpg", "default_mom_portrait.jpg")
$stashDir = Join-Path $env:TEMP ("tvguard_private_stash_" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $stashDir | Out-Null

try {
    Write-Host "[1/4] Temporarily stashing personal family assets for clean community APK build..." -ForegroundColor Cyan
    foreach ($name in $privateAssets) {
        $src = Join-Path $assetsDir $name
        if (Test-Path $src) {
            Move-Item $src (Join-Path $stashDir $name) -Force
            Write-Host "   - Stashed $name" -ForegroundColor Gray
        }
    }

    Write-Host "[2/4] Building signed clean release APK (v$Version) with Gradle 9.3.1..." -ForegroundColor Cyan
    $env:JAVA_HOME = $javaHome
    $env:PATH = "$javaHome\bin;$env:PATH"
    Push-Location $tvAgent
    try {
        & $gradleBat assembleRelease --no-daemon
        if ($LASTEXITCODE -ne 0) { throw "Gradle assembleRelease failed (exit $LASTEXITCODE)" }
    } finally {
        Pop-Location
    }

    $builtApk = Join-Path $tvAgent "app\build\outputs\apk\release\app-release.apk"
    if (-not (Test-Path $builtApk)) { throw "Built APK not found at $builtApk" }

    Write-Host "[3/4] Auditing APK entries to verify ZERO personal files bundled..." -ForegroundColor Cyan
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $zip = [System.IO.Compression.ZipFile]::OpenRead($builtApk)
    try {
        $leaks = $zip.Entries | Where-Object {
            $_.FullName -match "firebase_config\.json|default_dad_portrait|default_mom_portrait"
        }
        if ($leaks) {
            throw "PRIVACY AUDIT FAILED! Found private entries inside APK: $($leaks.FullName -join ', ')"
        }
    } finally {
        $zip.Dispose()
    }

    New-Item -ItemType Directory -Force -Path $outDir | Out-Null
    Copy-Item $builtApk $outApk -Force
    $sizeMB = [math]::Round((Get-Item $outApk).Length / 1MB, 2)
    $sha = (Get-FileHash $outApk -Algorithm SHA256).Hash
    Write-Host "[4/4] CLEAN COMMUNITY APK READY: $outApk ($sizeMB MB)" -ForegroundColor Green
    Write-Host "      SHA-256: $sha" -ForegroundColor Gray
} finally {
    # Always restore personal local assets back to user's workspace
    foreach ($name in $privateAssets) {
        $stashed = Join-Path $stashDir $name
        if (Test-Path $stashed) {
            Move-Item $stashed (Join-Path $assetsDir $name) -Force
        }
    }
    Remove-Item $stashDir -Recurse -Force -ErrorAction SilentlyContinue
    Write-Host "   + Restored local personal assets safely." -ForegroundColor Gray
}
