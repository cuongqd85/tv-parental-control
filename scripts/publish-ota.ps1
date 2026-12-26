param(
    [string]$ApkPath = "",
    [string]$ApkUrl = "",
    [string]$GithubRepo = "",
    [string]$Tag = "",
    [string]$Changelog = "Cap nhat tu dong TV Guard OTA",
    [switch]$ForceUpdate,
    [string]$ProjectId = "tv-control-e1d8e",
    [string]$AdminUid = "HtpCdbDlNbPHQEqdlDe8nQmxBGP2"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot

# 1. Read versionCode and versionName from tv-agent/app/build.gradle
$gradleFile = Join-Path $root "tv-agent\app\build.gradle"
if (-not (Test-Path $gradleFile)) {
    throw "Khong tim thay $gradleFile"
}
$gradleText = Get-Content $gradleFile -Raw
$verCodeMatch = [regex]::Match($gradleText, 'versionCode\s+(\d+)')
$verNameMatch = [regex]::Match($gradleText, 'versionName\s+[''"]([^''"]+)[''"]')
if (-not $verCodeMatch.Success -or -not $verNameMatch.Success) {
    throw "Khong doc duoc versionCode / versionName tu build.gradle"
}
$versionCode = [int]$verCodeMatch.Groups[1].Value
$versionName = $verNameMatch.Groups[1].Value
$shortVer = ($versionName -split '-')[0]

# 2. Locate APK
if ([string]::IsNullOrWhiteSpace($ApkPath)) {
    $candidates = @(
        (Join-Path $root "release\v$shortVer\TVGuard-v$shortVer-release.apk"),
        (Join-Path $root "tv-agent\app\build\outputs\apk\release\app-release.apk")
    )
    $ApkPath = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
}
if (-not $ApkPath -or -not (Test-Path $ApkPath)) {
    throw "Khong tim thay file APK! Truyen -ApkPath <duong_dan_apk>."
}
$ApkPath = (Resolve-Path $ApkPath).Path
$apkFileName = Split-Path -Leaf $ApkPath

# 3. Compute SHA-256
$sha256 = (Get-FileHash -Path $ApkPath -Algorithm SHA256).Hash.ToLowerInvariant()
Write-Host "APK        : $ApkPath" -ForegroundColor Gray
Write-Host "Version    : v$versionName (versionCode=$versionCode)" -ForegroundColor Cyan
Write-Host "SHA-256    : $sha256" -ForegroundColor Yellow

# 4. Optional auto-upload to GitHub Releases via gh CLI
if ([string]::IsNullOrWhiteSpace($ApkUrl) -and -not [string]::IsNullOrWhiteSpace($GithubRepo)) {
    $gh = Get-Command gh -ErrorAction SilentlyContinue
    if (-not $gh) {
        throw "Chua cai GitHub CLI (gh). Hay upload APK len GitHub Releases thu cong roi truyen -ApkUrl https://..."
    }
    if ([string]::IsNullOrWhiteSpace($Tag)) {
        $Tag = "v$shortVer"
    }
    Write-Host "[1/2] Dang tai $apkFileName len GitHub Releases ($GithubRepo @ $Tag)..." -ForegroundColor Cyan
    $existingRelease = & gh release view $Tag --repo $GithubRepo 2>$null
    if ($LASTEXITCODE -eq 0) {
        & gh release upload $Tag $ApkPath --repo $GithubRepo --clobber
    } else {
        & gh release create $Tag $ApkPath --repo $GithubRepo --title "TV Guard $Tag" --notes $Changelog
    }
    if ($LASTEXITCODE -ne 0) { throw "Tai APK len GitHub Releases that bai." }
    $ApkUrl = "https://github.com/$GithubRepo/releases/download/$Tag/$apkFileName"
}

if ([string]::IsNullOrWhiteSpace($ApkUrl) -or ($ApkUrl -notmatch '^https://')) {
    Write-Host ""
    Write-Host "Chua co -ApkUrl HTTPS hop le!" -ForegroundColor Yellow
    Write-Host "Cach dung:" -ForegroundColor White
    Write-Host "  1) Tai file $apkFileName len GitHub Releases (Public repo)." -ForegroundColor Gray
    Write-Host "  2) Copy link tai truc tiep (bat dau bang https://github.com/.../releases/download/...)." -ForegroundColor Gray
    Write-Host "  3) Chay lai:" -ForegroundColor Gray
    Write-Host "     powershell -ExecutionPolicy Bypass -File scripts\publish-ota.ps1 -ApkUrl `"https://github.com/USER/REPO/releases/download/v$shortVer/$apkFileName`" -Changelog `"Cap nhat moi`"" -ForegroundColor Cyan
    exit 1
}

# 5. Locate Firebase CLI (fast cached node binary or global firebase)
$fbArgs = @()
$cachedFb = Get-ChildItem "$env:LOCALAPPDATA\npm-cache\_npx\*\node_modules\firebase-tools\lib\bin\firebase.js" -ErrorAction SilentlyContinue | Select-Object -First 1
if ($cachedFb) {
    $fbExe = "node"
    $fbArgs = @($cachedFb.FullName)
} elseif (Get-Command firebase -ErrorAction SilentlyContinue) {
    $fbExe = "firebase"
} else {
    $fbExe = "npx.cmd"
    $fbArgs = @("-y", "firebase-tools@latest")
}

# 6. Write BOM-less JSON payload and publish to /app_release/latest
$publishedAt = [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds()
$payloadObj = [ordered]@{
    versionCode = $versionCode
    versionName = $versionName
    apkUrl      = $ApkUrl.Trim()
    sha256      = $sha256
    changelog   = $Changelog.Trim()
    forceUpdate = [bool]$ForceUpdate
    publishedAt = $publishedAt
}
$jsonText = $payloadObj | ConvertTo-Json -Compress
$tmpJson = Join-Path $env:TEMP "tvguard_ota_latest.json"
[System.IO.File]::WriteAllText($tmpJson, $jsonText, (New-Object System.Text.UTF8Encoding($false)))

$tmpAdmin = Join-Path $env:TEMP "tvguard_ota_admin.json"
[System.IO.File]::WriteAllText($tmpAdmin, "`"$AdminUid`"", (New-Object System.Text.UTF8Encoding($false)))

Write-Host "[2/2] Dang phat hanh OTA len Firebase RTDB ($ProjectId)..." -ForegroundColor Cyan
& $fbExe @fbArgs database:set /app_release/adminUid $tmpAdmin --project $ProjectId --force --non-interactive
if ($LASTEXITCODE -ne 0) { throw "Khong cap nhat duoc /app_release/adminUid" }

& $fbExe @fbArgs database:set /app_release/latest $tmpJson --project $ProjectId --force --non-interactive
if ($LASTEXITCODE -ne 0) { throw "Khong phat hanh duoc /app_release/latest" }

Remove-Item $tmpJson, $tmpAdmin -Force -ErrorAction SilentlyContinue

Write-Host ""
Write-Host "PHAT HANH OTA THANH CONG!" -ForegroundColor Green
Write-Host "  Phien ban : v$versionName (code $versionCode)" -ForegroundColor Cyan
Write-Host "  APK URL   : $ApkUrl" -ForegroundColor Cyan
Write-Host "  SHA-256   : $sha256" -ForegroundColor Gray
Write-Host "  -> TV & Tablet dang mo se nhan thong bao cap nhat ngay, hoac bam 'Cap nhat ngay' tren dien thoai 4G!" -ForegroundColor Yellow
