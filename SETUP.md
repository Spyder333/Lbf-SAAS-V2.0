# LBF Solutions — Fresh Computer Setup

> Repair your buckets with us · Lineboring and Fabrication solutions  
> Carlton Road, Harare, Zimbabwe, 17032 · 077 900 4626 · lineboringandfabrication@lbfsolutions.co.zw

## Quick Start on a Fresh Company PC

1. Install **Node.js LTS** from https://nodejs.org (no database server required).
2. Double-click:
   - **Windows**: `start-lbf.bat`
   - **macOS / Linux**: `./start-lbf.sh` (run `chmod +x start-lbf.sh` once if needed)
3. **Offline installation (no internet)**: This project includes an `offline-deps/` folder with a complete local npm cache for Windows x64 and Linux x64. Double-click `offline-deps\install-offline.bat` (Windows) or run `./offline-deps/install-offline.sh` (Linux/macOS), or run manually:
   ```bash
   npm ci --offline --legacy-peer-deps --no-audit --no-fund --cache ./offline-deps/npm-cache
   npm run build
   npm start
   ```
   See `offline-deps/README.md` for details.
4. Or install online in a terminal:
   ```bash
   npm install --legacy-peer-deps
   npm run build
   npm start
   ```
5. Open `http://localhost:3000` in Chrome or Edge.
6. Click **Install Desktop App** in the sidebar (or browser address bar icon) to pin LBF Solutions for full offline use.

## Workshop LAN Multi-PC Use

- Start the app on one host computer in the workshop.
- On other laptops on the same Wi-Fi/router, open **Sync & Setup**, select **Workshop LAN**, and enter `http://<HOST-IP>:3000`.
- Data is stored locally in `data/lbf-store.json` on the host PC and in browser storage on every offline laptop.

## Optional Environment Variables

Copy `.env.example` to `.env` if you want to customize:
- `PORT=3000`
- `LBF_DATA_DIR="./data"`
- `LBF_ADMIN_PASSCODE=` (optional passcode protecting server `/api/backup` and `/api/restore` over LAN)
