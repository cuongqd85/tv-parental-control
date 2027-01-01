$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$pkgPath = Join-Path $root "parent-web\package.json"
$controlTabPath = Join-Path $root "parent-web\src\components\ControlTab.jsx"

# === ANTI-WRONG-DEPLOY GUARD ===
if ($root -match "\\\.gemini\\antigravity\\scratch\\") {
    throw "CHOT CHAN AN TOAN: Khong duoc deploy tu thu muc scratch cu ($root)! Hay dung workspace chinh: F:\Projects\tv-parental-control"
}
if (-not (Test-Path $controlTabPath)) {
    throw "CHOT CHAN AN TOAN: Thieu ControlTab.jsx (dau hieu ban cu v6.x). Huy deploy de tranh ghi de mat tinh nang Zalo/v9!"
}
$pkg = Get-Content $pkgPath -Raw | ConvertFrom-Json
$major = [int](($pkg.version -split "\.")[0])
if ($major -lt 9) {
    throw "CHOT CHAN AN TOAN: Phien ban parent-web/package.json la $($pkg.version) (< 9.x). Huy deploy!"
}

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host " TV GUARD SAFE DEPLOY | Web v$($pkg.version)" -ForegroundColor Cyan
Write-Host " Workspace: $root" -ForegroundColor Gray
Write-Host "====================================================" -ForegroundColor Cyan

Write-Host "`n[0/4] Running Web & Contract Regression Tests (node --test) ..." -ForegroundColor Cyan
Set-Location $root
& node --test "parent-web\tests\regression.test.mjs"
if ($LASTEXITCODE -ne 0) {
    throw "CHOT CHAN AN TOAN: Regression tests failed! Huy deploy de khong lam hong ban dang chay!"
}

Write-Host "`n[1/4] Building parent-web PWA (auto-embedding version & VN timestamp) ..." -ForegroundColor Cyan
Set-Location (Join-Path $root "parent-web")
& npm.cmd run build
if ($LASTEXITCODE -ne 0) {
    throw "Web build failed!"
}

Set-Location $root
Write-Host "`n[2/4] Deploying Hosting + Database Rules to Firebase (tv-control-e1d8e) ..." -ForegroundColor Cyan
& npx.cmd -y firebase-tools deploy --only hosting,database --project tv-control-e1d8e --non-interactive
if ($LASTEXITCODE -ne 0) {
    throw "Firebase deploy failed!"
}

$driveMirror = "G:\My Drive\Ca nhan\Antigravaty\tv-parental-control"
$syncScript = Join-Path $root "scripts\sync-workspace.ps1"
if ((Test-Path $driveMirror) -and (Test-Path $syncScript) -and ($root -ne $driveMirror)) {
    Write-Host "`n[3/4] Auto-syncing clean source & dist to Google Drive mirror ..." -ForegroundColor Cyan
    & powershell -ExecutionPolicy Bypass -File $syncScript -Mode push -DriveDir $driveMirror -LocalDir $root
}

Write-Host "`n[4/4] DONE! Live at https://tv-control-e1d8e.web.app (Web v$($pkg.version))" -ForegroundColor Green
