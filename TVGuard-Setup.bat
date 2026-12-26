@echo off
chcp 65001 >nul
title TV Guard — Cong cu cai dat 1-Click (TV & Tablet)

where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [LOI] May tinh chua cai Node.js.
  echo Hay tai Node.js LTS mien phi tai: https://nodejs.org
  pause
  exit /b 1
)

echo.
echo ============================================================
echo   TV GUARD — 1-CLICK SETUP WIZARD (TV & TABLET)
echo   Dang khoi dong giao dien tai: http://127.0.0.1:4747
echo ============================================================
echo.

start "" "http://127.0.0.1:4747"
node "%~dp0setup-tool\server.js"
pause
