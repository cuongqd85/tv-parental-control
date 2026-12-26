param(
    [string]$TvIp = "192.168.1.8",
    [int]$AdbPort = 5555,
    [string]$ApkPath = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

# Auto-locate adb.exe even if not in system PATH on home PC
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

# Auto-select latest release APK (packaged release folder -> gradle release -> debug fallback)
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

$target = "${TvIp}:${AdbPort}"
$pkg = "com.tvguard.parental"
$accService = "$pkg/com.tvguard.parental.service.AppMonitorAccessibilityService"

Write-Host "APK: $ApkPath" -ForegroundColor Gray
Write-Host "ADB: $adb" -ForegroundColor Gray

Write-Host "[1/5] Đang kết nối TV TCL tại $target ..." -ForegroundColor Cyan
& $adb connect $target
$state = (& $adb -s $target get-state 2>&1)
if ($state -notmatch "device") {
    throw "Không kết nối được tới $target (trạng thái: $state). Hãy kiểm tra TV đã mở & bật USB/Network Debugging."
}

Write-Host "[2/5] Đang cài đặt TV Guard v9.6.0 APK ..." -ForegroundColor Cyan
& $adb -s $target install -r -g $ApkPath
if ($LASTEXITCODE -ne 0) { throw "ADB install thất bại" }

Write-Host "[3/5] Đang cấp quyền Usage Stats, Overlay & Doze Whitelist ..." -ForegroundColor Cyan
& $adb -s $target shell "pm grant $pkg android.permission.WRITE_SECURE_SETTINGS 2>/dev/null; true"
& $adb -s $target shell "appops set $pkg ACCESS_RESTRICTED_SETTINGS allow 2>/dev/null; true"
& $adb -s $target shell "appops set $pkg GET_USAGE_STATS allow"
& $adb -s $target shell "appops set $pkg SYSTEM_ALERT_WINDOW allow"
& $adb -s $target shell "dumpsys deviceidle whitelist +$pkg"
& $adb -s $target shell "appops set $pkg APP_AUTO_START allow 2>/dev/null; appops set $pkg AUTO_START allow 2>/dev/null; true"

Write-Host "[4/5] Đang bật AccessibilityService & NotificationListener (MediaSession) ..." -ForegroundColor Cyan
$existing = (& $adb -s $target shell "settings get secure enabled_accessibility_services").Trim()
if ($existing -eq "null" -or [string]::IsNullOrWhiteSpace($existing)) {
    $newVal = $accService
} elseif ($existing -split ":" -contains $accService) {
    $newVal = $existing
} else {
    $newVal = "$existing`:$accService"
}
& $adb -s $target shell "settings put secure enabled_accessibility_services '$newVal'"
& $adb -s $target shell "settings put secure accessibility_enabled 1"

$notifListener = "$pkg/com.tvguard.parental.service.MediaContentMonitorService"
& $adb -s $target shell "cmd notification allow_listener $notifListener 2>/dev/null; true"
Write-Host "   Accessibility + MediaSession Content Filter: OK" -ForegroundColor Gray

Write-Host "[5/5] Kiểm tra tiến trình TV Guard ..." -ForegroundColor Cyan
Start-Sleep -Seconds 2
$pidVal = (& $adb -s $target shell "pidof $pkg").Trim()
if ([string]::IsNullOrWhiteSpace($pidVal)) {
    & $adb -s $target shell "monkey -p $pkg -c android.intent.category.LEANBACK_LAUNCHER 1" | Out-Null
    Start-Sleep -Seconds 2
    $pidVal = (& $adb -s $target shell "pidof $pkg").Trim()
}
Write-Host "   Running PID: $pidVal" -ForegroundColor Gray
Write-Host "`nHOAN TAT! TV Guard v9.6.0 da san sang!" -ForegroundColor Green
Write-Host "Web 4G : https://tv-control-e1d8e.web.app" -ForegroundColor Cyan
Write-Host "Web LAN: http://${TvIp}:8787" -ForegroundColor Gray
