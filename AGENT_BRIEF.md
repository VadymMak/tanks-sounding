# AGENT BRIEF — tanks-sounding (Hull No. SK47)

Persistent context for any AI coding agent working in this repo.
**Read this file fully before writing code.** It encodes domain rules that are not
obvious from the source and that have already been broken once.

---

## 1. What this app is

A **local-only** vessel fuel management app. No cloud, no auth, no deployment.
Runs on the chief engineer's laptop: `npm run dev` → `http://localhost:3000`.

**Stack:** Next.js 14 (App Router) · TypeScript · Tailwind · shadcn/ui ·
better-sqlite3 · SQLite file `hernit.db` in the project root.

### Hard constraints — do not violate

- **Do not upgrade `better-sqlite3` past v11.** There is no Visual Studio on the target
  machine and no prebuilt binary for v12. It must keep resolving to a `11.x` release.
- **Do not add cloud services, auth, telemetry, or external APIs.** Everything runs offline.
- **Do not introduce a build step beyond `next build`.** No Docker, no monorepo tooling.
- Keep everything in TypeScript with the existing path alias `@/*`.

---

## 2. The vessel and its data

The app was migrated from a previous 16-tank vessel to **Hull No. SK47**, a 59m Anchor
Handling / Offshore Support Vessel. Source: Khiam Chuan Marine Pte Ltd, KCM/Q331A, Dec 2009.

### ⚠️ THE SINGLE MOST IMPORTANT FACT: there is no trim

The old vessel's tables were indexed by **depth × trim** and used bilinear interpolation.
**This vessel's tables are marked "No Trim, No Heel"** — a single condition. Volume is a
function of sounding *alone*.

```ts
getVolume(tankKey: string, sounding_m: number): number     // TWO arguments
getSounding(tankKey: string, volume_m3: number): number    // TWO arguments
```

**Never add a trim parameter back.** Never add fwd/aft draft or trim inputs to the UI.
They were deliberately removed because the data cannot support them. If you find yourself
writing `trim`, stop — you are reintroducing a deleted concept.

### The 10 tanks

Defined in `sounding_data.json`. Fixed display order (port/starboard paired by frame):

| # | Key | Name | Category | Max m³ | Max sounding | Density |
|---|---|---|---|---|---|---|
| 1 | `FOWG1.P` | FO WING TK 1 (P) | Fuel Oil | 33.80 | 4.30 | 0.850 |
| 2 | `FOWG1.S` | FO WING TK 1 (S) | Fuel Oil | 36.27 | 4.30 | 0.850 |
| 3 | `FODB2.P` | FO DB TK 2 (P) | Fuel Oil | 66.48 | 1.80 | 0.850 |
| 4 | `FODB2.S` | FO DB TK 2 (S) | Fuel Oil | 66.48 | 1.80 | 0.850 |
| 5 | `FODB3.P` | FO DB TK 3 (P) | Fuel Oil | 33.00 | 1.80 | 0.850 |
| 6 | `FOWG4.P` | FO WING TK 4 (P) | Fuel Oil | 101.95 ⚠️ | 5.20 ⚠️ | 0.850 |
| 7 | `FODAY.P` | FO DAY TK (P) | Fuel Oil | 15.88 | 3.10 | 0.850 |
| 8 | `FODAY.S` | FO DAY TK (S) | Fuel Oil | 15.88 | 3.10 | 0.850 |
| 9 | `BH.P` | BILGE HOLDING TANK (P) | Bilge/Sludge | 6.44 | 1.80 | 0.900 |
| 10 | `DO.S` | DIRTY OIL TANK (S) | Bilge/Sludge | 6.44 | 1.80 | 0.900 |

⚠️ **`FOWG4.P` data is incomplete.** The source scan ends at 5.20 m; rows 5.30–5.90 and the
FULL row are missing (they are on an unphotographed booklet page). The tank carries an
`incomplete` field in `sounding_data.json`. Real capacity is ~116 m³. **Surface this in the
UI wherever the tank's capacity matters** (a small amber note is enough) and never silently
present 101.95 m³ as the true maximum.

Tank keys contain dots (`FODB2.P`). Always `encodeURIComponent()` them in URLs and query strings.

---

## 3. Domain rules — never break these

1. **Fixed tank display order.** Every tank list — daily page, bunker allocation, all reports,
   history — renders in `TANK_ORDER`. Never sort alphabetically, never rely on DB row order.
   Get the list from `getAllTanks()` / `getBunkerableTanks()`, which are already ordered.

2. **Bunkering splits across multiple tanks** for trim and list balance. Port and starboard
   tanks receive **equal** quantities. The existing iterative equal-distribution algorithm in
   `app/bunker-in/page.tsx` implements this — do not "simplify" it.

3. **90% fill is the auto-distribution target cap, not a warning.** Amber only above 95%,
   red above 100%. These live in `vessel.config.json` as `fillCapPct` / `warnPct` / `errorPct`.

4. **Every bunker figure is shown in both MT and US gallons.**
   `MT → m³` (divide by density) → litres (×1000) → US gal (×0.264172).
   Use `mtToUsGal()` from `lib/vessel.ts`. Never re-implement the conversion inline.

5. **Weight is always `volume × user-entered density`.** The booklet's Weight column is
   computed at a fixed density (0.850 / 0.900) and is only a *default*. Real deliveries arrive
   at other densities. Never hardcode a density anywhere.

6. **Interpolation is linear in sounding only** (see §2).

---

## 4. Architecture — where things live

### `vessel.config.json` (project root) — the swap point

```json
{
  "vesselName": "Hull No. SK47",
  "vesselType": "59m Anchor Handling / Offshore Support Vessel",
  "hullNo": "SK47",
  "imo": "",
  "bunkerCategories": ["Fuel Oil"],
  "soundingDataFile": "sounding_data.json",
  "databaseFile": "hernit.db",
  "fuelGrades": ["MGO", "LSMGO", "VLSFO", "HFO"],
  "fillCapPct": 90, "warnPct": 95, "errorPct": 100,
  "usGallonsPerLitre": 0.264172
}
```

**Moving the app to another vessel must remain a data-only change**: edit this file, drop in a
new `sounding_data.json`. If you ever hardcode a vessel name, tank key, density, or capacity
in a component, you have broken the core design goal.

### `lib/vessel.ts`

`VESSEL`, `VESSEL_NAME`, `FUEL_GRADES`, `BUNKER_CATEGORIES`, `FILL_CAP_PCT`, `WARN_PCT`,
`ERROR_PCT`, `mtToUsGal(mt, density)`, `usGalToMt(usGal, density)`.

### `lib/sounding-data.ts`

`getVolume`, `getSounding`, `TANK_ORDER`, `getAllTanks()`, `getTanksByCategory(cat)`,
`getBunkerableTanks()`, `getCategories()`, `getTankMeta()`, `defaultDensityFor(key)`,
`CATEGORY_DENSITY`, `DEFAULT_BUNKER_DENSITY`, `pctFull(key, volume)`,
`SOUNDING_SOURCE`, `SOUNDING_CONDITION`.

`sounding_data.json` shape:

```jsonc
{
  "vessel": "...", "hullNo": "SK47", "source": "...", "condition": "No Trim, No Heel",
  "soundingStep": 0.10,
  "tankOrder": ["FOWG1.P", "..."],
  "tanks": {
    "FODB2.P": {
      "tankName": "FO DB TK 2 (P)", "category": "Fuel Oil", "contents": "FUEL OIL",
      "defaultDensity": 0.85, "maxCapacity": 66.48, "maxSounding": 1.80,
      "table": [[0.00, 0.07], [0.10, 1.84], "... [sounding_m, volume_m3] ..."]
    }
  }
}
```

### `lib/db.ts` — schema and all queries

Tables: `daily_logs` → `tank_soundings` (FK cascade) · `bunker_in` · `bunker_out` ·
`tank_config` · `consumption_events` (declared, never written) · `private_logs` →
`private_tank_soundings`.

`syncTankConfig()` runs on every DB open and mirrors `tank_config` onto whatever is in
`sounding_data.json` — upserting present tanks, deleting absent ones. **Do not revert this to
a one-time seed.** The original seed-once logic silently kept a previous vessel's tanks alive.

### API routes (`app/api/`)

| Route | Methods | Notes |
|---|---|---|
| `/api/daily-log?date=YYYY-MM-DD` | GET, POST | POST upserts by date; replaces all soundings for that date |
| `/api/tank-rob?tank_key=&date=` | GET | Latest sounding row at or before `date` |
| `/api/consumption?from=&to=&tanks=` | GET, POST | GET = per-tank consumption; POST applies deductions to a daily log |
| `/api/bunker-in` | GET, POST | GET returns **all** records |
| `/api/bunker-in/[id]` | DELETE | |
| `/api/bunker-out` | GET, POST | |
| `/api/bunker-out/[id]` | DELETE | |
| `/api/history` | GET | Unified event feed |
| `/api/tank-config` | GET | Ordered by `TANK_ORDER` |
| `/api/private-log` | GET, POST | Requires `x-pw` header |

### Pages

`/` daily sounding (Sections A/B/C) · `/consumption` · `/bunker-in` · `/bunker-out` ·
`/history` · `/reports` (**placeholder — this is the next job**) ·
`/bk` (hidden, not in nav, password-gated private calc — **leave it alone**).

---

## 5. Gotchas that have already caused bugs

1. **Hydration mismatches.** Never call `format(new Date(), …)` at module scope and render the
   result. Server and client produce different values and React throws error #425. Initialise
   date state to `''` and populate it in a mount `useEffect`.

2. **`next build` runs ESLint and fails on unused variables.** Always run `npx tsc --noEmit`
   *and* `npx next build` before declaring work finished.

3. **Saving a daily log replaces every sounding for that date.** `upsertDailyLog` deletes and
   re-inserts. Partial saves silently drop tanks.

4. **A tank saved with sounding 0 is currently filtered out of the save**, so `getLatestTankRob`
   falls back to an older date and resurrects stale ROB. If you touch the save path, fix this.

---

## 6. Known open issues (do not "discover" these — they are known)

| # | Issue |
|---|---|
| 1 | `FOWG4.P` table truncated at 5.20 m (see §2). Awaiting the missing booklet page. |
| 2 | **Bunker IN/OUT never update ROB.** They write only to their own tables; `tank_soundings` is untouched, so bunkering is invisible to `getLatestTankRob` until the next daily sounding is entered. Consumption POST *does* write back. This inconsistency is unresolved — **ask the user before changing it.** |
| 3 | Bunker operations store **one row per tank with no operation ID** linking the tanks of a single operation. Grouping currently relies on `bdn_number` + `date_commenced`. |
| 4 | `getConsumption` takes `rob_start` from the most recent log **on or before** `from`, so the `from` day's own consumption falls outside the window. |
| 5 | Old-vessel rows remain in `bunker_in` (5 rows) with tank keys that no longer exist. They appear in History as unknown tanks. Needs a deliberate purge, never an automatic one. |
| 6 | `consumption_events` is declared but never written to. |
| 7 | `package-lock.json` pins `better-sqlite3` **11.10.0**, not 11.9.1. Still v11 with prebuilts, so it works — just be aware. |

---

## 7. CURRENT TASK — Reports page (`app/reports/page.tsx`)

Replace the "Coming Soon" placeholder with a fully working reports page: **three tabs**.
`components/ui/tabs.tsx` and `components/ui/table.tsx` already exist and are unused — use them.

### Tab 1 — Daily ROB report

- Date picker (default: today).
- Fetch `GET /api/daily-log?date=…`.
- Table of all 10 tanks in `TANK_ORDER`: **tank name · sounding (m) · density · volume (m³) ·
  weight (MT) · % full**.
- **Grouped by category** (`Fuel Oil`, `Bilge/Sludge`) with a **subtotal row per category** and
  a **grand total row**.
- Tanks with no sounding for that date: show as `—`, not `0`. Make the distinction visible.
- Header block: vessel name, date, port, notes.
- Empty state when no log exists for the chosen date.

### Tab 2 — Bunker IN report

- Date-range picker (default: last 30 days).
- Fetch `GET /api/bunker-in`, filter client-side on `date_commenced` within range.
- **Group rows into operations** by `bdn_number` + `date_commenced` (see issue 3). Render **one
  printable record per operation**, each showing:
  - supplier · barge/terminal · BDN number · port · date commenced/completed
  - fuel grade · density · temperature · viscosity
  - **tank allocation table**: tank name · quantity MT · quantity US gal · sounding before → after
    · ROB before → after
  - **totals row** (MT and US gal)
  - surveyor · remarks
- Empty state when the range has no operations.

### Tab 3 — Consumption report

- Date-range picker (default: last 30 days).
- Fetch `GET /api/consumption?from=…&to=…`.
- Table per tank in `TANK_ORDER`: **ROB at start · bunker IN received · bunker OUT delivered ·
  ROB at end · net consumption (MT)**.
- **Total row.**
- **Average daily consumption** = total net consumption ÷ number of days in range.
- **Amber highlight on any row with negative net consumption** (it means the figures don't
  reconcile — usually issue 2 above). Add a short explanatory note under the table.

### All three tabs

- **Print button** → `window.print()`.
- **Export JSON button** → download the report's underlying data as a `.json` file.
- **Print CSS**: add `@media print` rules to `app/globals.css` that hide the nav bar, the tab
  strip, all buttons and date pickers, and render clean **black-on-white** (the app is dark
  themed — this matters). Use Tailwind `print:` utilities where practical.
- Vessel name from `VESSEL_NAME`, never hardcoded.
- Report header on print should include vessel name, report title, date/range, and generation
  timestamp.

### Definition of done

1. `npx tsc --noEmit` clean.
2. `npx next build` clean (remember: unused vars fail the build).
3. All three tabs render with real data and with empty data without crashing.
4. Print preview is legible black-on-white with no nav/buttons.
5. No hardcoded vessel name, tank key, capacity, or density anywhere in the new code.
6. Tank order matches `TANK_ORDER` in every table.

---

## 8. After Reports

Ask the user before starting any of these — several are decisions, not tasks:

- Issue 2 (bunker ROB writeback) — a correctness decision, needs the user's call.
- Issue 5 (purging old-vessel rows) — destructive, needs explicit approval.
- `FOWG4.P` completion once the missing booklet page is supplied.
