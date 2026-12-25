#!/usr/bin/env bash
set -e
echo "======================================================"
echo "  LBF Solutions - Heavy Mobile Line Boring Portal"
echo "  Carlton Road, Harare, Zimbabwe"
echo "======================================================"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required. Install Node.js LTS from https://nodejs.org"
  exit 1
fi
if [ ! -d "node_modules" ]; then
  if [ -d "offline-deps/npm-cache" ]; then
    echo "Installing dependencies offline from offline-deps/npm-cache ..."
    npm ci --offline --legacy-peer-deps --no-audit --no-fund --cache offline-deps/npm-cache
  else
    echo "Installing dependencies for first-time setup..."
    npm install --legacy-peer-deps
  fi
fi
if [ ! -f "dist/server.js" ]; then
  echo "Building production bundle..."
  npm run build
fi
echo "Starting LBF Solutions on http://localhost:3000 ..."
(sleep 2 && (xdg-open http://localhost:3000 || open http://localhost:3000 || true)) >/dev/null 2>&1 &
node dist/server.js
