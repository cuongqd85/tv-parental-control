param(
    [switch]$Release,
    [string]$Version = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$pkg = Get-Content (Join-Path $root "parent-web\package.json") -Raw | ConvertFrom-Json
if (-not $Version) { $Version = $pkg.version }

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host " TV GUARD FULL VERIFICATION | v$Version" -ForegroundColor Cyan
Write-Host "====================================================" -ForegroundColor Cyan

Write-Host "`n[1/4] Running Web & Contract Regression Tests (node --test) ..." -ForegroundColor Cyan
Set-Location $root
& node --test "parent-web\tests\regression.test.mjs"
if ($LASTEXITCODE -ne 0) { throw "Web regression tests FAILED!" }

Write-Host "`n[2/4] Building parent-web PWA ..." -ForegroundColor Cyan
Set-Location (Join-Path $root "parent-web")
& npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw "Web build FAILED!" }

$gradleBat = @(
    "C:\Users\cuong\.gradle\wrapper\dists\gradle-9.3.1-bin\gradle-9.3.1\bin\gradle.bat",
    (Get-ChildItem "$env:USERPROFILE\.gradle\wrapper\dists" -Recurse -Filter "gradle.bat" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1 -ExpandProperty FullName)
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $gradleBat) { throw "Gradle (>= 9.3.1) not found!" }

$jdkCandidates = @(
    "$env:LOCALAPPDATA\Android\jdk-17",
    "C:\Users\cuong\AppData\Local\ai-chat-jdk17\jdk-17.0.21.1+2",
    "C:\Users\cuong\.gemini\antigravity\scratch\jdk",
    $env:JAVA_HOME
)
$javaHome = $jdkCandidates | Where-Object { $_ -and (Test-Path (Join-Path $_ "bin\java.exe")) } | Select-Object -First 1
if (-not $javaHome) { throw "No JDK 17 found!" }

$env:JAVA_HOME = $javaHome
$env:PATH = "$javaHome\bin;$env:PATH"

Write-Host "`n[3/4] Running Android JUnit Regression Tests (testDebugUnitTest) ..." -ForegroundColor Cyan
Push-Location (Join-Path $root "tv-agent")
try {
    & $gradleBat testDebugUnitTest --no-daemon
    if ($LASTEXITCODE -ne 0) { throw "Android unit tests FAILED!" }
} finally {
    Pop-Location
}

if ($Release) {
    Write-Host "`n[4/4] Building clean signed release APK (v$Version) ..." -ForegroundColor Cyan
    & powershell -ExecutionPolicy Bypass -File (Join-Path $root "scripts\build-community-apk.ps1") -Version $Version
    if ($LASTEXITCODE -ne 0) { throw "Release APK build FAILED!" }
} else {
    Write-Host "`n[4/4] Building Android debug APK (compile check) ..." -ForegroundColor Cyan
    Push-Location (Join-Path $root "tv-agent")
    try {
        & $gradleBat assembleDebug --no-daemon
        if ($LASTEXITCODE -ne 0) { throw "Debug APK build FAILED!" }
    } finally {
        Pop-Location
    }
}

Write-Host "`nALL CHECKS PASSED FOR TV GUARD v$Version!" -ForegroundColor Green
