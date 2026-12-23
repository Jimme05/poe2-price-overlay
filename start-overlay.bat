@echo off
setlocal
cd /d "%~dp0"
set ELECTRON_RUN_AS_NODE=
if not exist "dist\main.js" (
  call npm.cmd run build
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo Electron binary not found. Please run: node node_modules\electron\install.js
  pause
  exit /b 1
)
start "" "node_modules\electron\dist\electron.exe" .
exit /b 0
