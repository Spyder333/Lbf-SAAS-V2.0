@echo off
title LBF Solutions - Local Workshop Server
echo ======================================================
echo   LBF Solutions - Heavy Mobile Line Boring Portal
echo   Carlton Road, Harare, Zimbabwe
echo ======================================================
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Node.js is not installed. Install Node.js LTS from https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing dependencies for first-time setup...
  call npm install
)
if not exist dist\server.js (
  echo Building production bundle...
  call npm run build
)
echo Starting LBF Solutions on http://localhost:3000 ...
start "" "http://localhost:3000"
node dist\server.js
pause
