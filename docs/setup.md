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

| Service | Port | Hostname |
|---------|------|----------|
| Vite UI (dev) | 5174 | https://minds.local |
| Express API | 3100 | https://api.minds.local |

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
