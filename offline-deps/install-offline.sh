#!/usr/bin/env bash
set -e
echo "======================================================"
echo "  LBF Solutions - Offline npm Package Installer"
echo "  Installing from local cache (no internet required)"
echo "======================================================"
if ! command -v node >/dev/null 2>&1; then
  echo "[ERROR] Node.js is required. Install Node.js LTS first."
  exit 1
fi
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
if [ ! -f "$APP_DIR/package.json" ]; then
  echo "[ERROR] Could not find package.json in $APP_DIR"
  exit 1
fi
if [ ! -d "$SCRIPT_DIR/npm-cache" ]; then
  echo "[ERROR] Offline cache folder $SCRIPT_DIR/npm-cache is missing."
  exit 1
fi
echo "Installing npm packages from $SCRIPT_DIR/npm-cache ..."
npm --prefix "$APP_DIR" ci --offline --legacy-peer-deps --no-audit --no-fund --cache "$SCRIPT_DIR/npm-cache"
echo ""
echo "[OK] Offline dependencies installed cleanly."
echo "Run ./start-lbf.sh in the project folder to build and launch LBF Solutions."
