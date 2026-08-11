# Setup — local Mac + iPad

## Prerequisites

- Node.js 20+
- npm
- Caddy + NSS (HTTPS local certs): `brew install caddy nss`
- Optional: add hosts entries on the Mac:

```bash
echo "127.0.0.1 minds.local api.minds.local" | sudo tee -a /etc/hosts
caddy trust
```

## Launch

```bash
./run.sh
# or
em_start
```

`run.sh` / `em_start` open **https://minds.local** (not `127.0.0.1`) when Caddy is installed.

| Service | Port | Hostname |
|---------|------|----------|
| Vite UI (dev) | 5174 | https://minds.local |
| Express API | 3100 | https://api.minds.local |

Vite allows `minds.local` via `server.allowedHosts` in `client/vite.config.js`. If you see “Blocked request. This host…”, restart after pulling that config (`em_stop` then `em_start`).

Deps live under `target/server/node_modules` and `target/client/node_modules` (symlinked from each package). If logs show `Cannot find module 'body-parser'` from `target/node_modules/server/express`, that is the old broken layout — run `em_stop`, then `em_start` (updated `run.sh` migrates automatically).

In **dev**, do not browse `http://127.0.0.1:3100` for the UI — that port is the API only. Use https://minds.local or http://127.0.0.1:5174.

In **prod** (`RUN_MODE=prod` / `em_start_prod`), Express serves the built client on **3100**. Update Caddy to proxy `minds.local` → `3100` if you use prod mode often (dev workspace Caddyfile targets Vite `5174`).

## iPad on the same Wi‑Fi

Safari needs a reachable URL:

1. **Simplest for testing on the Mac:** use https://minds.local on the Mac browser (or Simulator).
2. **Physical iPad:** find your Mac LAN IP (`ipconfig getifaddr en0`), then either:
   - Open `http://<mac-lan-ip>:5174` on the iPad (dev), ensuring the Vite/API bind allows LAN — for Phase 1 the servers bind `127.0.0.1` for safety; set `HOST=0.0.0.0` in `run.sh` exports when you intentionally want LAN access, or
   - Run a LAN-facing reverse proxy and keep PINs private.

Speech and UI sounds require a **first tap** (Kid Mode button) to unlock iOS audio.

## Logs

`~/workspace/logs/early-minds/` — `startup.log`, `server.log`, `frontend-dev.log`

```bash
em_status
em_logs
em_logs full
```

## PIN defaults

- Admin gate: `1234`
- Teacher verification after notebook: `1234`

Change via `PUT /api/settings` with `{ "adminPin": "...", "teacherPin": "..." }`.
