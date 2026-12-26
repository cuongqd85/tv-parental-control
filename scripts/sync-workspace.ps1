<#
.SYNOPSIS
    Đồng bộ dự án TV Guard giữa Google Drive (lưu trữ sạch, nhẹ) và ổ cứng cục bộ (build siêu nhanh, tránh lỗi EBADF/lock file).
.DESCRIPTION
    - Mode 'pull': Copy mã nguồn sạch từ Drive về ổ cục bộ (mặc định F:\Projects\tv-parental-control hoặc C:\Dev\tv-parental-control),
      tự động cấu hình local.properties theo đúng Android SDK của máy hiện tại.
    - Mode 'push': Đồng bộ ngược mã nguồn + thành phẩm gọn (parent-web\dist, app-release.apk) lên Drive,
      TUYỆT ĐỐI KHÔNG đẩy node_modules / build intermediates / .gradle gây phình Drive.
    - Cờ -CleanLocal (dùng với push): Sau khi xác nhận đẩy thành công lên Drive sẽ xóa bản làm việc cục bộ để giải phóng 100% dung lượng ổ máy.
    - Cờ -DryRun: Chạy thử để xem danh sách file sẽ đồng bộ mà không thay đổi dữ liệu thật.
.EXAMPLE
    .\scripts\sync-workspace.ps1 -Mode pull
    .\scripts\sync-workspace.ps1 -Mode push -DryRun
    .\scripts\sync-workspace.ps1 -Mode push -CleanLocal
#>
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet("pull", "push")]
    [string]$Mode,

    [string]$DriveDir = "",

    [string]$LocalDir = "",

    [switch]$CleanLocal,

    [switch]$DryRun
)

$ErrorActionPreference = "Stop"
if ([string]::IsNullOrWhiteSpace($DriveDir)) {
    $DriveDir = Split-Path -Parent $PSScriptRoot
}
if ([string]::IsNullOrWhiteSpace($LocalDir)) {
    $LocalDir = if (Test-Path "F:\") { "F:\Projects\tv-parental-control" } else { "C:\Dev\tv-parental-control" }
}

# Các thư mục rác / phụ thuộc nặng KHÔNG BAO GIỜ đồng bộ lên/xuống Google Drive
$ExcludeDirs = @(
    "node_modules",
    ".gradle",
    "build",
    ".firebase",
    ".git",
    "__pycache__"
)

$ExcludeFiles = @(
    "*.log",
    "*.tmp",
    "local.properties"
)

function Invoke-RobocopySafe {
    param(
        [string]$Source,
        [string]$Dest,
        [string[]]$ExDirs,
        [string[]]$ExFiles,
        [switch]$Mirror,
        [switch]$ListOnly
    )
    if (-not (Test-Path $Source)) {
        throw "Không tìm thấy thư mục nguồn: $Source"
    }
    if (-not $ListOnly -and -not (Test-Path $Dest)) {
        New-Item -ItemType Directory -Force -Path $Dest | Out-Null
    }
    $argsList = @($Source, $Dest, "/E", "/R:2", "/W:1", "/NFL", "/NDL", "/NP")
    if ($Mirror) { $argsList += "/PURGE" }
    if ($ListOnly) { $argsList += "/L" }
    if ($ExDirs.Count -gt 0) {
        $argsList += "/XD"
        $argsList += $ExDirs
    }
    if ($ExFiles.Count -gt 0) {
        $argsList += "/XF"
        $argsList += $ExFiles
    }
    & robocopy @argsList | Out-Host
    # Robocopy exit codes 0..7 indicate success (8+ indicates error)
    if ($LASTEXITCODE -ge 8) {
        throw "Robocopy thất bại với mã lỗi $LASTEXITCODE ($Source -> $Dest)"
    }
}

Write-Host "====================================================" -ForegroundColor Cyan
Write-Host " TV Guard Workspace Sync | Mode: $($Mode.ToUpper())" -ForegroundColor Cyan
Write-Host " Drive : $DriveDir" -ForegroundColor Gray
Write-Host " Local : $LocalDir" -ForegroundColor Gray
if ($DryRun) { Write-Host " [DRY-RUN] Chỉ xem trước, không ghi/xóa file thật" -ForegroundColor Yellow }
Write-Host "====================================================" -ForegroundColor Cyan

if ($Mode -eq "pull") {
    Write-Host "[1/2] Kéo mã nguồn sạch từ Google Drive về ổ cục bộ..." -ForegroundColor Cyan
    Invoke-RobocopySafe -Source $DriveDir -Dest $LocalDir -ExDirs $ExcludeDirs -ExFiles $ExcludeFiles -ListOnly:$DryRun

    Write-Host "[2/2] Tự động nhận diện Android SDK trên máy hiện tại..." -ForegroundColor Cyan
    $sdkPath = "$env:LOCALAPPDATA\Android\Sdk"
    if (Test-Path $sdkPath) {
        $escapedSdk = $sdkPath.Replace("\", "\\").Replace(":", "\:")
        $localPropFile = Join-Path $LocalDir "tv-agent\local.properties"
        if (-not $DryRun) {
            Set-Content -Path $localPropFile -Value "sdk.dir=$escapedSdk" -Encoding ASCII
        }
        Write-Host "   Đã cấu hình local.properties -> $sdkPath" -ForegroundColor Green
    } else {
        Write-Host "   Chưa thấy Android SDK tại $sdkPath (bỏ qua nếu máy này chỉ làm Web)." -ForegroundColor Yellow
    }

    Write-Host "`nHOÀN TẤT PULL! Hãy mở workspace tại: $LocalDir" -ForegroundColor Green
    Write-Host "Xem trạng thái bàn giao tại: $(Join-Path $LocalDir 'HANDOFF_SUMMARY.md')" -ForegroundColor Gray
}
elseif ($Mode -eq "push") {
    if (-not (Test-Path $LocalDir)) {
        throw "Không tìm thấy thư mục cục bộ: $LocalDir"
    }

    Write-Host "[1/3] Đẩy mã nguồn sạch từ ổ cục bộ lên Google Drive (bỏ node_modules & build)..." -ForegroundColor Cyan
    Invoke-RobocopySafe -Source $LocalDir -Dest $DriveDir -ExDirs $ExcludeDirs -ExFiles $ExcludeFiles -ListOnly:$DryRun

    Write-Host "[2/3] Đồng bộ các file thành phẩm gọn nhẹ (app-release.apk)..." -ForegroundColor Cyan
    $localApk = Join-Path $LocalDir "tv-agent\app\build\outputs\apk\release\app-release.apk"
    $driveApkDir = Join-Path $DriveDir "tv-agent\app\build\outputs\apk\release"
    if (Test-Path $localApk) {
        if (-not $DryRun) {
            New-Item -ItemType Directory -Force -Path $driveApkDir | Out-Null
            Copy-Item -Force $localApk (Join-Path $driveApkDir "app-release.apk")
        }
        Write-Host "   Đã cập nhật app-release.apk lên Drive!" -ForegroundColor Green
    }

    if ($CleanLocal) {
        Write-Host "[3/3] Dọn bản làm việc cục bộ để giải phóng dung lượng ổ cứng..." -ForegroundColor Yellow
        if ($DryRun) {
            Write-Host "   [DRY-RUN] Sẽ xóa thư mục: $LocalDir" -ForegroundColor Yellow
        } else {
            Remove-Item -Recurse -Force $LocalDir
            Write-Host "   Đã xóa sạch $LocalDir — toàn bộ mã nguồn & thành phẩm đã an toàn trên Google Drive!" -ForegroundColor Green
        }
    } else {
        Write-Host "[3/3] Giữ nguyên bản cục bộ (dùng thêm cờ -CleanLocal nếu muốn giải phóng ổ cứng sau khi đẩy)." -ForegroundColor Gray
    }

    Write-Host "`nHOÀN TẤT PUSH! Mở máy khác chỉ cần chạy: .\scripts\sync-workspace.ps1 -Mode pull" -ForegroundColor Green
}
