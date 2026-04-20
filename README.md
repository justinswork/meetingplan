# meetingplan

A self-hosted, ad-free group availability scheduler — like when2meet.com, but you run it yourself.

## Features

- **Public share link** per event (`/e/:id`) — paste into email, chat, or a calendar invite; anyone with the link enters their name and marks availability. No accounts required.
- **Optional per-person private links** — when you want to address specific participants by name.
- **Date-only voting or date+time voting** — pick a day from a calendar, or additionally drag across a 15/30-minute grid.
- **Password-protected events** — optional; stored as a scrypt-hashed record, required as a header on all API calls for that event.
- **Live group heatmap** — per-date bars for day-only events, a color-scaled grid for time events, updates instantly when you mark your own availability and every few seconds for others.
- **"My events" home page** — per-browser list of events you've created and joined, via localStorage. No accounts.
- **Host deletion** — organizer can delete an event from their home list; participant links 404 gracefully.

## Stack

- Node.js + Express 4 + TypeScript
- SQLite via `better-sqlite3` (single file in `data/`)
- Vanilla TypeScript frontend bundled with esbuild
- No external services, no analytics, no trackers

## Run locally

```
npm install
npm run build
npm start
```

Then open [http://localhost:3000](http://localhost:3000).

During development:

```
npm run dev   # rebuilds on save and restarts the server
```

## Configuration

Environment variables:

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP port |
| `HOST` | `0.0.0.0` | Bind address (use `localhost` to restrict to loopback) |
| `MEETINGPLAN_DATA_DIR` | `./data` | Where `meetingplan.db` lives |

The server prints its reachable URLs on startup (loopback + each LAN address).

## Deploying

### Windows / Linux host

Just run `npm start`. Use a process supervisor (systemd, NSSM, pm2, etc.) to keep it alive. Put it behind a reverse proxy (nginx, Caddy, Cloudflare Tunnel) for HTTPS.

### Synology NAS (Container Manager / Docker)

The project has no native-only dependencies beyond `better-sqlite3`, which compiles during `npm install`. Build a simple image like:

```dockerfile
FROM node:22-alpine
WORKDIR /app
RUN apk add --no-cache python3 make g++ && \
    ln -sf python3 /usr/bin/python
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV PORT=3000 MEETINGPLAN_DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 3000
CMD ["node", "dist/server/index.js"]
```

Mount a persistent volume at `/data` so the SQLite database survives container restarts.

## URL map

| Path | Purpose |
| --- | --- |
| `/` | "My events" home — per-browser list of created + joined events |
| `/new` | Create a new event |
| `/a/:adminToken` | Admin page — copy public / private links, see heatmap, delete event |
| `/e/:eventId` | Public share link — first visit prompts for name, then redirects to `/p/:token` |
| `/p/:participantToken` | Participant page — set your availability, see group view |

## Data model

Two tables, both in `data/meetingplan.db`:

- `events` — one row per event (id, tokens, name, dates as JSON, time range, timezone, password hash, host participant token, `time_voting` flag)
- `participants` — one row per person (token, event_id, name, slots as JSON); `ON DELETE CASCADE` when the event goes away

Deleting an event also deletes all participant rows.

## License

MIT — see [LICENSE](LICENSE).
