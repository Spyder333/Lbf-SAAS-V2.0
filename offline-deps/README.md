# Offline Dependencies (`offline-deps/`)

This folder contains the local npm package cache (`npm-cache/`), lockfile copies (`package.json`, `package-lock.json`), and installer scripts so **LBF Solutions** can be installed on a fresh company computer with **zero internet connection** once Node.js LTS is installed.

## What Is Included

- `npm-cache/` — Cached npm tarballs (`.tgz`) for every dependency and devDependency in `package.json` / `package-lock.json`, including native binaries for **Windows x64** and **Linux x64**.
- `package.json` & `package-lock.json` — Matching manifest and full v3 lockfile with resolved URLs and integrity hashes.
- `install-offline.bat` — One-click Windows offline installer.
- `install-offline.sh` — macOS / Linux offline installer.

## How to Install Offline on a Fresh PC

1. Install **Node.js LTS** (v20 or v22) from an offline installer or USB drive.
2. Copy the entire LBF Solutions project folder (including `offline-deps/`) onto the computer.
3. Run:
   - **Windows**: Double-click `offline-deps\install-offline.bat` (or double-click `start-lbf.bat` directly — it auto-detects `offline-deps\npm-cache`).
   - **Linux / macOS**: Run:
     ```bash
     chmod +x offline-deps/install-offline.sh start-lbf.sh
     ./offline-deps/install-offline.sh
     ```
   - **Manual command** (from the project root):
     ```bash
     npm ci --offline --legacy-peer-deps --no-audit --no-fund --cache ./offline-deps/npm-cache
     npm run build
     npm start
     ```

## Refreshing the Offline Cache (When Packages Change)

If you add or upgrade dependencies later on an internet-connected PC, refresh `offline-deps/npm-cache` and keep the lockfile copies in sync:

```bash
npm install --package-lock-only --legacy-peer-deps --cache ./offline-deps/npm-cache
npm ci --legacy-peer-deps --no-audit --no-fund --cache ./offline-deps/npm-cache
cp package.json package-lock.json offline-deps/
```

## Notes

- **Platform binaries**: Windows x64 and Linux x64 native binaries (`esbuild`, `rolldown`, `lightningcss`, `@tailwindcss/oxide`, `@typescript/typescript`) are pre-cached. If installing on macOS (Apple Silicon / Intel) or ARM64 offline, run `npm cache add --cache ./offline-deps/npm-cache <pkg>` once on a matching online machine first.
- **`--legacy-peer-deps` flag**: Required because `vite@8` declares an optional peer range on `esbuild` newer than `devDependencies`'s `esbuild@^0.25.0`.
