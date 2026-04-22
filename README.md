# meetingplan

A self-hosted, ad-free group availability scheduler, no need to create any account or sign in!

https://meet.justink.ing

![meetingplan screenshot](docs/screenshot.png)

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

## License

MIT — see [LICENSE](LICENSE).
