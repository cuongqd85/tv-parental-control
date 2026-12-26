param(
    [string]$Target = "",
    [string]$ApkPath = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$env:ADB_MDNS_OPENSCREEN = "1"

# Auto-locate adb.exe
$adbCmd = Get-Command adb -ErrorAction SilentlyContinue
if ($adbCmd) {
    $adb = $adbCmd.Source
} else {
    $candidates = @(
        "$env:LOCALAPPDATA\Android\Sdk\platform-tools\adb.exe",
        "C:\Android\Sdk\platform-tools\adb.exe",
        "C:\platform-tools\adb.exe"
    )
    $adb = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $adb) {
        throw "Không tìm thấy adb.exe! Hãy cài Android Platform-Tools hoặc thêm vào PATH."
    }
}

# Auto-select latest release APK
if ([string]::IsNullOrWhiteSpace($ApkPath)) {
    $apkCandidates = @(
        "$root\release\v9.6.0\TVGuard-v9.6.0-release.apk",
        "$root\tv-agent\app\build\outputs\apk\release\app-release.apk",
        "$root\release\v9.5.0\TVGuard-v9.5.0-release.apk",
        "$root\tv-agent\app\build\outputs\apk\debug\app-debug.apk"
    )
    $ApkPath = $apkCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}

if (-not $ApkPath -or -not (Test-Path $ApkPath)) {
    throw "Không tìm thấy file APK để cài đặt."
}

$pkg = "com.tvguard.parental"
$accService = "$pkg/com.tvguard.parental.service.AppMonitorAccessibilityService"
$notifListener = "$pkg/com.tvguard.parental.service.MediaContentMonitorService"

Write-Host "=== TV GUARD — TU DONG SETUP TABLET (TRO NANG + OVERLAY + CHONG TAT NGAM) ===" -ForegroundColor Cyan
Write-Host "APK: $ApkPath" -ForegroundColor Gray
Write-Host "ADB: $adb" -ForegroundColor Gray

& $adb start-server | Out-Null
Start-Sleep -Seconds 1

# Auto-discover Tablet if -Target not provided
if ([string]::IsNullOrWhiteSpace($Target)) {
    # 1. Check USB-connected devices first (skip TV TCP endpoints)
    $devLines = (& $adb devices | Select-Object -Skip 1) | Where-Object { $_ -match "\s+device$" }
    foreach ($line in $devLines) {
        $serial = ($line -split "\s+")[0]
        if ($serial -notmatch "^192\.168\.\d+\.\d+:5555$") {
            $Target = $serial
            Write-Host "[Auto] Phát hiện Tablet qua USB: $Target" -ForegroundColor Green
            break
        }
    }
}

if ([string]::IsNullOrWhiteSpace($Target)) {
    # 2. Check mDNS Wireless Debugging (_adb-tls-connect._tcp)
    Start-Sleep -Seconds 2
    $mdns = (& $adb mdns services 2>&1) | Out-String
    $m = [regex]::Match($mdns, "_adb-tls-connect\._tcp\s+([0-9\.]+:\d+)")
    if ($m.Success) {
        $Target = $m.Groups[1].Value
        Write-Host "[Auto] Phát hiện Tablet qua Wireless Debugging mDNS: $Target" -ForegroundColor Green
        & $adb connect $Target | Out-Null
    }
}

if ([string]::IsNullOrWhiteSpace($Target)) {
    Write-Host "`nChưa thấy Tablet kết nối USB hoặc Wireless Debugging!" -ForegroundColor Yellow
    Write-Host "Trên Tablet, mở: Cài đặt -> Tùy chọn nhà phát triển -> Gỡ lỗi không dây (Wireless Debugging) -> BẬT" -ForegroundColor White
    $inputTarget = Read-Host "Nhập IP:Port hiện trên Tablet (ví dụ 192.168.1.5:38451) hoặc cắm cáp USB rồi nhấn Enter"
    if (-not [string]::IsNullOrWhiteSpace($inputTarget)) {
        $Target = $inputTarget.Trim()
        & $adb connect $Target
    } else {
        $devLines = (& $adb devices | Select-Object -Skip 1) | Where-Object { $_ -match "\s+device$" }
        $Target = ($devLines | Select-Object -First 1) -replace "\s+device$", ""
    }
}

if ([string]::IsNullOrWhiteSpace($Target)) {
    throw "Không tìm thấy Tablet nào để thiết lập."
}

if ($Target -match ":") {
    & $adb connect $Target | Out-Null
}
$state = (& $adb -s $Target get-state 2>&1) | Out-String
if ($state -notmatch "device") {
    throw "Không kết nối được tới Tablet $Target (trạng thái: $($state.Trim())). Kiểm tra đã BẬT Gỡ lỗi không dây / USB Debugging và bấm Cho phép."
}

$model = ((& $adb -s $Target shell "getprop ro.product.manufacturer; getprop ro.product.model") -join " ").Trim()
$androidVer = (& $adb -s $Target shell "getprop ro.build.version.release").Trim()
Write-Host "[1/6] Đã kết nối Tablet: $model (Android $androidVer) [$Target]" -ForegroundColor Green

Write-Host "[2/6] Cài đặt / Cập nhật TV Guard APK ..." -ForegroundColor Cyan
& $adb -s $Target install -r -g $ApkPath
if ($LASTEXITCODE -ne 0) { throw "ADB install thất bại trên Tablet" }

Write-Host "[3/6] Mở khóa Restricted Settings (Android 13/14/15) & cấp WRITE_SECURE_SETTINGS tự phục hồi Trợ năng ..." -ForegroundColor Cyan
& $adb -s $Target shell "pm grant $pkg android.permission.WRITE_SECURE_SETTINGS 2>/dev/null; true"
& $adb -s $Target shell "appops set $pkg ACCESS_RESTRICTED_SETTINGS allow 2>/dev/null; true"
& $adb -s $Target shell "appops set $pkg GET_USAGE_STATS allow"
& $adb -s $Target shell "appops set $pkg SYSTEM_ALERT_WINDOW allow"
& $adb -s $Target shell "appops set $pkg REQUEST_INSTALL_PACKAGES allow 2>/dev/null; true"
& $adb -s $Target shell "appops set $pkg RUN_IN_BACKGROUND allow 2>/dev/null; true"
& $adb -s $Target shell "appops set $pkg RUN_ANY_IN_BACKGROUND allow 2>/dev/null; true"
& $adb -s $Target shell "dumpsys deviceidle whitelist +$pkg"
& $adb -s $Target shell "appops set $pkg APP_AUTO_START allow 2>/dev/null; appops set $pkg AUTO_START allow 2>/dev/null; true"

Write-Host "[4/6] Bật Dịch vụ Trợ năng (AccessibilityService) cho TV Guard ..." -ForegroundColor Cyan
$existing = (& $adb -s $Target shell "settings get secure enabled_accessibility_services").Trim()
if ($existing -eq "null" -or [string]::IsNullOrWhiteSpace($existing)) {
    $newVal = $accService
} elseif ($existing -split ":" -contains $accService) {
    $newVal = $existing
} else {
    $newVal = "${existing}:${accService}"
}
& $adb -s $Target shell "settings put secure enabled_accessibility_services '$newVal'"
& $adb -s $Target shell "settings put secure accessibility_enabled 1"
Write-Host "   enabled_accessibility_services = $newVal" -ForegroundColor Gray

Write-Host "[5/6] Bật quyền đọc Media / Lọc Shorts (NotificationListener) ..." -ForegroundColor Cyan
& $adb -s $Target shell "cmd notification allow_listener $notifListener 2>/dev/null; true"

Write-Host "[6/6] Khởi động dịch vụ TV Guard & kiểm tra trạng thái thực tế ..." -ForegroundColor Cyan
& $adb -s $Target shell "am start-foreground-service -n $pkg/com.tvguard.parental.service.GuardForegroundService 2>/dev/null || am startservice -n $pkg/com.tvguard.parental.service.GuardForegroundService 2>/dev/null; true"
Start-Sleep -Seconds 2
$accEnabledNow = (& $adb -s $Target shell "settings get secure accessibility_enabled").Trim()
$accListNow = (& $adb -s $Target shell "settings get secure enabled_accessibility_services").Trim()
$pidVal = (& $adb -s $Target shell "pidof $pkg").Trim()
if ([string]::IsNullOrWhiteSpace($pidVal)) {
    & $adb -s $Target shell "monkey -p $pkg -c android.intent.category.LAUNCHER 1" | Out-Null
    Start-Sleep -Seconds 2
    $pidVal = (& $adb -s $Target shell "pidof $pkg").Trim()
}

Write-Host "`n=== KET QUA SETUP TABLET ===" -ForegroundColor Green
Write-Host "   Accessibility Enabled : $accEnabledNow" -ForegroundColor White
Write-Host "   Active Services       : $accListNow" -ForegroundColor Gray
Write-Host "   TV Guard Running PID  : $pidVal" -ForegroundColor White
Write-Host "HOAN TAT! Tablet da bat Tro nang, Hien thi de & san sang khoa app tu xa!" -ForegroundColor Green
