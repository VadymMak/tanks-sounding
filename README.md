# Tanks Sounding

A vessel fuel management web application built with Next.js. Tracks tank soundings, bunker operations, fuel consumption, and generates daily reports for maritime use.

## Features

- **Tank Sounding** — view current ROB (Remaining on Board) for all tanks with visual fill indicators
- **Bunker In / Bunker Out** — log bunkering operations with timestamp and quantity
- **Consumption** — record daily fuel consumption per tank
- **Daily Log** — structured daily reports for officers
- **History** — full audit log of all operations
- **Reports** — aggregated fuel reports

## Tech Stack

- [Next.js 14](https://nextjs.org) — App Router, API Routes
- [SQLite](https://www.sqlite.org) via `better-sqlite3` — local database (`hernit.db`)
- [Tailwind CSS](https://tailwindcss.com) + [shadcn/ui](https://ui.shadcn.com) — UI components
- TypeScript

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Project Structure

```
app/
  api/              # API routes (bunker-in, bunker-out, consumption, etc.)
  bunker-in/        # Bunkering intake page
  bunker-out/       # Bunkering discharge page
  consumption/      # Fuel consumption page
  history/          # Operations history
  reports/          # Fuel reports
components/         # React components (TankCard, NavBar, etc.)
lib/
  db.ts             # SQLite database client
  sounding-data.ts  # Tank sounding table parser
sounding_data.json  # Tank calibration tables
```

## Database

Uses a local SQLite file (`hernit.db`). Database is created automatically on first run.
