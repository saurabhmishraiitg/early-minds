# Early Minds

Local-first hybrid learning app for a 5-year-old: the iPad guides with big taps + speech, while writing/drawing happens in a physical notebook. Parent/teacher unlocks completion with a passcode.

## Quick start

```bash
# once
brew install caddy nss
echo "127.0.0.1 minds.local api.minds.local" | sudo tee -a /etc/hosts
# once after caddy install
caddy trust

cd early-minds
./run.sh
```

Opens **https://minds.local** when Caddy is available.

- UI: https://minds.local  
- API: https://api.minds.local/api/health  
- Backup UI (dev only): http://127.0.0.1:5174 — not `:3100` (API)

Shell helpers (after sourcing `~/.zshrc`): `em_start` · `em_stop` · `em_status` · `em_logs`

## Modes

| Mode | How | What |
|------|-----|------|
| **Kid Mode** | Home → unicorn button | Sections → activities → listen/tap → notebook task → hint practice → teacher PIN → celebration |
| **Admin Mode** | Home → tools button → PIN `1234` | Theme, speech speed, sections, **Import activity** popup (JSON), activity sounds |

Default PIN for admin + teacher verification: **`1234`** (change in Admin → settings API / future UI).

## Stack

- **Client:** React 19 + Vite + Tailwind 4  
- **Server:** Node.js 22.5+ + Express + SQLite (`node:sqlite`)  
- **Audio:** Web Speech API + Web Audio UI tones  
- **Hosting:** Caddy local HTTPS (`minds.local`)

## Runtime layout

```
target/data/early-minds.db   # SQLite
target/uploads/              # optional media
target/server/node_modules/  # server deps (symlinked from server/node_modules)
target/client/node_modules/  # client deps (symlinked from client/node_modules)
~/workspace/logs/early-minds/  # startup.log, server.log, frontend-dev.log
```

## Content

- Seeded sections: Animals, Plants, Space, Words, Shapes  
- Extensible activity JSON schema — see `PLAN.md` and `docs/ai-skill-prompt.md`  
- Admin → Activities → **Import activity** → paste AI JSON (success banner + list update)

## Docs

- [REQUIREMENTS.md](REQUIREMENTS.md) — product goals  
- [PLAN.md](PLAN.md) — pedagogy + schema + phases  
- [docs/ai-skill-prompt.md](docs/ai-skill-prompt.md) — LLM content generator prompt  
- [docs/setup.md](docs/setup.md) — local Wi‑Fi / iPad notes  

## Security

No cloud, no auth beyond local PIN gates. Binds to `127.0.0.1`. For iPad on the same Wi‑Fi, point the tablet at your Mac’s LAN IP or use Caddy + hosts on the Mac and access via that hostname if DNS/hosts is shared — see `docs/setup.md`. Do not expose ports to the public internet.
