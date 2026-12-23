# PoE2 Price Overlay

Lightweight, monochrome Windows desktop overlay for **Path of Exile 2** that displays real-time market prices for ground loot alongside any loot filter (such as FilterBlade) plus a compact automatic Map Timer — 100% compliant with GGG's ToS (no game memory reading).

## Features
- **Live Ground Loot Pricing:** Uses Windows Native OCR (persistent PowerShell/WinRT worker) to read FilterBlade item plates on screen and display live prices from `poe.ninja` (with `poe2scout` fallback).
- **Multi-Currency Display:** Switch between `Exalted`, `Chaos`, and `Divine` instantly (`Alt+U`) with live exchange rates synced on startup.
- **Category & Item Filters:** Filter drops by `poe.ninja` economy groups (General Drops, Endgame & Trials, League Mechanics) or hide individual items.
- **Compact Map Timer:** Automatically tracks map run durations, Hideout pauses, same-portal resumes, and deaths from `Client.txt`. Collapses to a minimal clock when not hovered.
- **Click-Through & Pinning:** Drag, resize, adjust opacity/scale, and pin panels so clicks pass straight through to the game.
- **OBS / Screenshot Friendly:** Captures cleanly in OBS, Discord, and Windows screenshots without OCR self-reading.

## Requirements
- Windows 10 / 11 (uses built-in Windows Media OCR)
- Node.js 18+

## Setup & Run
```powershell
npm install
npm run build
```

Then double-click `start-overlay.bat` (or run `npm start`).

## Development
```powershell
npm run typecheck
npm test
npm run build
npm run dist # Build Windows NSIS Setup (.exe) into release/
```

## Git Branching & Release Workflow
- `main` — Production / Stable releases only. Tagging `vX.Y.Z` on `main` automatically builds and publishes the Windows `.exe` installer via GitHub Actions.
- `develop` — Integration branch for upcoming changes.
- `feat/*` / `fix/*` — Feature and bugfix branches created from `develop` and merged back into `develop` before releasing to `main`.

### Publishing a New Version
```powershell
npm version patch   # bumps package.json version and creates tag v1.0.x
git push origin main --tags
```

## Architecture (MVC)
- `src/models/` — Data types, default league data, and `poe.ninja` market repository
- `src/services/` — Price lookup, Windows OCR worker bridge, `Client.txt` tailer
- `src/controllers/` — State management, scan loop, clipboard watcher, map timer logic
- `src/views/` & `src/styles/` — Frameless transparent Electron renderer views and monochrome CSS
- `src/host/` — System Tray icon and context menu
