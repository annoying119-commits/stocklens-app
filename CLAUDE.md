# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev      # Start Electron + Vite dev server (opens the app)
npm run build    # TypeScript compile + Vite build + electron-builder package
npm run lint     # ESLint check
npx tsc --noEmit # Type-check only (no output)
```

## Architecture

StockLens is an Electron desktop app (Windows 11) for AI-based stock analysis, built with Electron + Vite + React + TypeScript.

### Process Structure
- **`electron/main.ts`** — Electron main process: creates BrowserWindow, handles IPC
- **`electron/preload.ts`** — Preload script: exposes `window.ipcRenderer` to renderer via contextBridge
- **`src/`** — Renderer process (React app)

### Renderer (`src/renderer/`)
| Folder | Purpose |
|--------|---------|
| `screens/` | 11 top-level screens (SCR-01 ~ SCR-11), routed via react-router-dom |
| `components/` | Reusable UI components |
| `hooks/` | Custom React hooks |
| `services/` | External API clients (stock prices, news RSS, Claude API) |
| `utils/` | Technical indicator calculation, prediction engine, paper trading logic |
| `store/` | Zustand global state (`useAppStore.ts`) |
| `types/` | TypeScript interfaces — `stock.ts` (candles, indicators, prediction) and `trading.ts` (orders, positions, accounts) |
| `styles/` | `theme.css` — TradingView-style dark theme CSS variables |

### Routing
Uses `MemoryRouter` (required for Electron — no file:// hash routing). Routes defined in `src/App.tsx`.

### Global State (`useAppStore`)
Single Zustand store holds: `selectedTicker`, `candleData`, `indicators`, `prediction`, `newsItems`, `watchlist`, `isLoading`, `activeAccount`.

### Theme
CSS variables in `src/renderer/styles/theme.css` imported in `App.tsx`. Key vars: `--bg-primary`, `--bg-secondary`, `--bg-card`, `--text-primary`, `--accent-blue/green/red/yellow`, `--border`.

### Key Dependencies
- `lightweight-charts` — TradingView candlestick charts
- `technicalindicators` — TA indicator calculations (TA-01 ~ TA-10)
- `zustand` — global state
- `better-sqlite3` — local database (native module, main process only)
- `@anthropic-ai/sdk` — Claude API for AI analysis
- `react-router-dom` — screen navigation
- `recharts` — profit analysis charts

### native modules note
`better-sqlite3` is a native Node.js module — it must be used in the **main process** (or via IPC), not in the renderer.
