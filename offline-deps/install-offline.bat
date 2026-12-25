@echo off
title LBF Solutions - Offline Dependency Installer
echo ======================================================
echo   LBF Solutions - Offline npm Package Installer
echo   Installing from local cache (no internet required)
echo ======================================================
where node >nul 2>nul
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Node.js is not installed. Install Node.js LTS first.
  pause
  exit /b 1
)
set "SCRIPT_DIR=%~dp0"
set "APP_DIR=%SCRIPT_DIR%.."
if not exist "%APP_DIR%\package.json" (
  echo [ERROR] Could not find package.json in "%APP_DIR%".
  pause
  exit /b 1
)
if not exist "%SCRIPT_DIR%npm-cache" (
  echo [ERROR] Offline cache folder "%SCRIPT_DIR%npm-cache" is missing.
  pause
  exit /b 1
)
echo Installing npm packages from "%SCRIPT_DIR%npm-cache" ...
pushd "%APP_DIR%"
call npm ci --offline --legacy-peer-deps --no-audit --no-fund --cache "%SCRIPT_DIR%npm-cache"
set "INSTALL_CODE=%ERRORLEVEL%"
popd
if %INSTALL_CODE% NEQ 0 (
  echo.
  echo [ERROR] Offline installation failed. Check offline-deps\README.md for troubleshooting.
  pause
  exit /b %INSTALL_CODE%
)
echo.
echo [OK] Offline dependencies installed cleanly.
echo Run start-lbf.bat in the project folder to build and launch LBF Solutions.
pause
