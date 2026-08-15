import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'
import soundingJson from '../sounding_data.json'
import { VESSEL } from './vessel'
import { TANK_ORDER } from './sounding-data'

const SOURCE_PATH = path.join(process.cwd(), VESSEL.databaseFile)
const TMP_PATH = path.join('/tmp', VESSEL.databaseFile)

// On Vercel and similar read-only filesystems, copy the db to /tmp first.
function resolveDbPath(): string {
  try {
    fs.accessSync(SOURCE_PATH, fs.constants.W_OK)
    return SOURCE_PATH
  } catch {
    if (!fs.existsSync(TMP_PATH)) {
      if (fs.existsSync(SOURCE_PATH)) {
        fs.copyFileSync(SOURCE_PATH, TMP_PATH)
        const walSrc = SOURCE_PATH + '-wal'
        const shmSrc = SOURCE_PATH + '-shm'
        if (fs.existsSync(walSrc)) fs.copyFileSync(walSrc, TMP_PATH + '-wal')
        if (fs.existsSync(shmSrc)) fs.copyFileSync(shmSrc, TMP_PATH + '-shm')
      }
    }
    return TMP_PATH
  }
}

const DB_PATH = resolveDbPath()

let _db: Database.Database | null = null

export function getDb(): Database.Database {
  if (_db) return _db
  _db = new Database(DB_PATH)
  _db.pragma('journal_mode = WAL')
  _db.pragma('foreign_keys = ON')
  initSchema(_db)
  return _db
}

function initSchema(db: Database.Database) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS daily_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      fwd_draft REAL,
      aft_draft REAL,
      trim_avg REAL,
      port TEXT,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tank_soundings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_id INTEGER NOT NULL REFERENCES daily_logs(id) ON DELETE CASCADE,
      tank_key TEXT NOT NULL,
      sounding_m REAL,
      density REAL,
      volume_m3 REAL,
      weight_mt REAL,
      pct_full REAL,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS consumption_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL,
      tank_key TEXT NOT NULL,
      amount_mt REAL,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bunker_in (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_commenced TEXT,
      date_completed TEXT,
      supplier TEXT,
      barge_name TEXT,
      bdn_number TEXT,
      port_location TEXT,
      fuel_grade TEXT,
      density REAL,
      temp_c REAL,
      viscosity REAL,
      quantity_mt REAL,
      quantity_usgal REAL,
      tank_key TEXT,
      sounding_before_m REAL,
      sounding_after_m REAL,
      rob_before_mt REAL,
      rob_after_mt REAL,
      surveyor TEXT,
      remarks TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS bunker_out (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date_commenced TEXT,
      date_completed TEXT,
      receiving_installation TEXT,
      installation_type TEXT,
      port_location TEXT,
      delivery_note TEXT,
      fuel_grade TEXT,
      density REAL,
      quantity_mt REAL,
      quantity_usgal REAL,
      tank_key TEXT,
      sounding_before_m REAL,
      sounding_after_m REAL,
      rob_before_mt REAL,
      rob_after_mt REAL,
      authorised_by TEXT,
      purpose TEXT,
      remarks TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tank_config (
      tank_key TEXT PRIMARY KEY,
      tank_name TEXT,
      category TEXT,
      max_capacity_m3 REAL
    );

    CREATE TABLE IF NOT EXISTS private_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      date TEXT NOT NULL UNIQUE,
      trim_avg REAL DEFAULT 0,
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS private_tank_soundings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      log_id INTEGER NOT NULL REFERENCES private_logs(id) ON DELETE CASCADE,
      tank_key TEXT NOT NULL,
      sounding_m REAL,
      density REAL,
      volume_m3 REAL,
      weight_mt REAL,
      pct_full REAL,
      created_at TEXT DEFAULT (datetime('now'))
    );
  `)
  syncTankConfig(db)
}

/**
 * Mirror tank_config onto whatever is currently in sounding_data.json.
 *
 * The old implementation seeded once and then early-returned forever, so
 * swapping in another vessel's sounding data left the previous vessel's tanks
 * sitting in the table. This re-syncs every start: tanks in the data are
 * inserted or updated, tanks no longer in the data are removed.
 */
function syncTankConfig(db: Database.Database) {
  const tanks = (soundingJson as {
    tanks: Record<string, { tankName: string; category: string; maxCapacity: number }>
  }).tanks

  const upsert = db.prepare(`
    INSERT INTO tank_config (tank_key, tank_name, category, max_capacity_m3)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(tank_key) DO UPDATE SET
      tank_name = excluded.tank_name,
      category = excluded.category,
      max_capacity_m3 = excluded.max_capacity_m3
  `)
  const remove = db.prepare('DELETE FROM tank_config WHERE tank_key = ?')

  const sync = db.transaction(() => {
    const wanted = new Set(Object.keys(tanks))
    for (const [key, tank] of Object.entries(tanks)) {
      upsert.run(key, tank.tankName, tank.category, tank.maxCapacity)
    }
    const existing = db.prepare('SELECT tank_key FROM tank_config').all() as { tank_key: string }[]
    for (const row of existing) {
      if (!wanted.has(row.tank_key)) remove.run(row.tank_key)
    }
  })
  sync()
}

// ── Daily logs ──────────────────────────────────────────────────────────────

export function getDailyLog(date: string) {
  const db = getDb()
  const log = db.prepare('SELECT * FROM daily_logs WHERE date = ?').get(date) as DailyLog | undefined
  if (!log) return null
  const soundings = db.prepare('SELECT * FROM tank_soundings WHERE log_id = ?').all(log.id) as TankSounding[]
  return { ...log, soundings }
}

export function upsertDailyLog(payload: {
  date: string
  fwd_draft: number
  aft_draft: number
  trim_avg: number
  port: string
  notes: string
  soundings: Array<{
    tank_key: string
    sounding_m: number
    density: number
    volume_m3: number
    weight_mt: number
    pct_full: number
  }>
}) {
  const db = getDb()
  const existing = db.prepare('SELECT id FROM daily_logs WHERE date = ?').get(payload.date) as { id: number } | undefined

  let logId: number
  if (existing) {
    db.prepare(
      'UPDATE daily_logs SET fwd_draft=?, aft_draft=?, trim_avg=?, port=?, notes=? WHERE id=?'
    ).run(payload.fwd_draft, payload.aft_draft, payload.trim_avg, payload.port, payload.notes, existing.id)
    logId = existing.id
    db.prepare('DELETE FROM tank_soundings WHERE log_id = ?').run(logId)
  } else {
    const result = db.prepare(
      'INSERT INTO daily_logs (date, fwd_draft, aft_draft, trim_avg, port, notes) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(payload.date, payload.fwd_draft, payload.aft_draft, payload.trim_avg, payload.port, payload.notes)
    logId = result.lastInsertRowid as number
  }

  const insertSounding = db.prepare(
    'INSERT INTO tank_soundings (log_id, tank_key, sounding_m, density, volume_m3, weight_mt, pct_full) VALUES (?, ?, ?, ?, ?, ?, ?)'
  )
  for (const s of payload.soundings) {
    insertSounding.run(logId, s.tank_key, s.sounding_m, s.density, s.volume_m3, s.weight_mt, s.pct_full)
  }
  return logId
}

// ── Tank ROB ─────────────────────────────────────────────────────────────────

export function getLatestTankRob(tankKey: string, asOfDate: string): number {
  const db = getDb()
  // Most recent daily log on or before asOfDate
  const row = db.prepare(`
    SELECT ts.weight_mt
    FROM tank_soundings ts
    JOIN daily_logs dl ON dl.id = ts.log_id
    WHERE ts.tank_key = ? AND dl.date <= ?
    ORDER BY dl.date DESC
    LIMIT 1
  `).get(tankKey, asOfDate) as { weight_mt: number } | undefined
  return row?.weight_mt ?? 0
}

export function getLatestTankSounding(tankKey: string, asOfDate: string) {
  const db = getDb()
  const row = db.prepare(`
    SELECT ts.*
    FROM tank_soundings ts
    JOIN daily_logs dl ON dl.id = ts.log_id
    WHERE ts.tank_key = ? AND dl.date <= ?
    ORDER BY dl.date DESC
    LIMIT 1
  `).get(tankKey, asOfDate) as TankSounding | undefined
  return row ?? null
}

// ── Bunker IN ────────────────────────────────────────────────────────────────

export function insertBunkerIn(payload: Omit<BunkerInRecord, 'id' | 'created_at'>) {
  const db = getDb()
  const result = db.prepare(`
    INSERT INTO bunker_in (
      date_commenced, date_completed, supplier, barge_name, bdn_number,
      port_location, fuel_grade, density, temp_c, viscosity,
      quantity_mt, quantity_usgal, tank_key,
      sounding_before_m, sounding_after_m, rob_before_mt, rob_after_mt,
      surveyor, remarks
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    payload.date_commenced, payload.date_completed, payload.supplier, payload.barge_name,
    payload.bdn_number, payload.port_location, payload.fuel_grade, payload.density,
    payload.temp_c, payload.viscosity, payload.quantity_mt, payload.quantity_usgal,
    payload.tank_key, payload.sounding_before_m, payload.sounding_after_m,
    payload.rob_before_mt, payload.rob_after_mt, payload.surveyor, payload.remarks
  )
  return result.lastInsertRowid as number
}

export function getBunkerInAll() {
  const db = getDb()
  return db.prepare('SELECT * FROM bunker_in ORDER BY date_commenced DESC').all() as BunkerInRecord[]
}

export function getBunkerInById(id: number) {
  const db = getDb()
  return db.prepare('SELECT * FROM bunker_in WHERE id = ?').get(id) as BunkerInRecord | undefined
}

export function deleteBunkerIn(id: number) {
  const db = getDb()
  return db.prepare('DELETE FROM bunker_in WHERE id = ?').run(id)
}

// ── Bunker OUT ───────────────────────────────────────────────────────────────

export function insertBunkerOut(payload: Omit<BunkerOutRecord, 'id' | 'created_at'>) {
  const db = getDb()
  const result = db.prepare(`
    INSERT INTO bunker_out (
      date_commenced, date_completed, receiving_installation, installation_type,
      port_location, delivery_note, fuel_grade, density,
      quantity_mt, quantity_usgal, tank_key,
      sounding_before_m, sounding_after_m, rob_before_mt, rob_after_mt,
      authorised_by, purpose, remarks
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    payload.date_commenced, payload.date_completed, payload.receiving_installation,
    payload.installation_type, payload.port_location, payload.delivery_note,
    payload.fuel_grade, payload.density, payload.quantity_mt, payload.quantity_usgal,
    payload.tank_key, payload.sounding_before_m, payload.sounding_after_m,
    payload.rob_before_mt, payload.rob_after_mt, payload.authorised_by,
    payload.purpose, payload.remarks
  )
  return result.lastInsertRowid as number
}

export function getBunkerOutAll() {
  const db = getDb()
  return db.prepare('SELECT * FROM bunker_out ORDER BY date_commenced DESC').all() as BunkerOutRecord[]
}

export function getBunkerOutById(id: number) {
  const db = getDb()
  return db.prepare('SELECT * FROM bunker_out WHERE id = ?').get(id) as BunkerOutRecord | undefined
}

export function deleteBunkerOut(id: number) {
  const db = getDb()
  return db.prepare('DELETE FROM bunker_out WHERE id = ?').run(id)
}

// ── History ───────────────────────────────────────────────────────────────────

export function getHistory(filters: {
  from?: string
  to?: string
  type?: string
  tank?: string
  fuel_grade?: string
}) {
  const db = getDb()
  const events: HistoryEvent[] = []

  const dateFrom = filters.from ?? '1900-01-01'
  const dateTo = filters.to ?? '9999-12-31'

  if (!filters.type || filters.type === 'daily') {
    const rows = db.prepare(`
      SELECT dl.id, dl.date, dl.port, dl.trim_avg, ts.tank_key, ts.weight_mt, ts.sounding_m, ts.volume_m3
      FROM daily_logs dl
      LEFT JOIN tank_soundings ts ON ts.log_id = dl.id
      WHERE dl.date BETWEEN ? AND ?
      ${filters.tank ? 'AND (ts.tank_key = ? OR ts.tank_key IS NULL)' : ''}
      ORDER BY dl.date DESC
    `).all(dateFrom, dateTo, ...(filters.tank ? [filters.tank] : [])) as Array<{
      id: number; date: string; port: string; trim_avg: number
      tank_key: string; weight_mt: number; sounding_m: number; volume_m3: number
    }>

    for (const r of rows) {
      events.push({
        id: `daily-${r.id}-${r.tank_key}`,
        type: 'daily',
        date: r.date,
        tank_key: r.tank_key,
        key_value: r.weight_mt != null ? `${r.weight_mt.toFixed(2)} MT` : '-',
        details: { port: r.port, trim: r.trim_avg, sounding: r.sounding_m, volume: r.volume_m3, rob: r.weight_mt },
        db_id: r.id,
      })
    }
  }

  if (!filters.type || filters.type === 'bunker_in') {
    const rows = db.prepare(`
      SELECT * FROM bunker_in
      WHERE substr(date_commenced, 1, 10) BETWEEN ? AND ?
      ${filters.tank ? 'AND tank_key = ?' : ''}
      ${filters.fuel_grade ? 'AND fuel_grade = ?' : ''}
      ORDER BY date_commenced DESC
    `).all(
      dateFrom, dateTo,
      ...(filters.tank ? [filters.tank] : []),
      ...(filters.fuel_grade ? [filters.fuel_grade] : [])
    ) as BunkerInRecord[]

    for (const r of rows) {
      events.push({
        id: `bunker_in-${r.id}`,
        type: 'bunker_in',
        date: r.date_commenced ?? '',
        tank_key: r.tank_key,
        key_value: `+${r.quantity_mt?.toFixed(2)} MT`,
        details: r,
        db_id: r.id,
      })
    }
  }

  if (!filters.type || filters.type === 'bunker_out') {
    const rows = db.prepare(`
      SELECT * FROM bunker_out
      WHERE substr(date_commenced, 1, 10) BETWEEN ? AND ?
      ${filters.tank ? 'AND tank_key = ?' : ''}
      ${filters.fuel_grade ? 'AND fuel_grade = ?' : ''}
      ORDER BY date_commenced DESC
    `).all(
      dateFrom, dateTo,
      ...(filters.tank ? [filters.tank] : []),
      ...(filters.fuel_grade ? [filters.fuel_grade] : [])
    ) as BunkerOutRecord[]

    for (const r of rows) {
      events.push({
        id: `bunker_out-${r.id}`,
        type: 'bunker_out',
        date: r.date_commenced ?? '',
        tank_key: r.tank_key,
        key_value: `-${r.quantity_mt?.toFixed(2)} MT`,
        details: r,
        db_id: r.id,
      })
    }
  }

  return events.sort((a, b) => (b.date > a.date ? 1 : -1))
}

// ── Consumption ───────────────────────────────────────────────────────────────

export function insertConsumptionEvents(
  date: string,
  entries: Array<{ tank_key: string; amount_mt: number }>,
) {
  const db = getDb()
  const insert = db.prepare(
    'INSERT INTO consumption_events (date, tank_key, amount_mt) VALUES (?, ?, ?)',
  )
  const tx = db.transaction(() => {
    for (const e of entries) {
      if (e.amount_mt > 0) insert.run(date, e.tank_key, e.amount_mt)
    }
  })
  tx()
}

export function getConsumption(from: string, to: string, tankKeys?: string[]) {
  const db = getDb()

  const rows = db.prepare('SELECT tank_key, tank_name, category FROM tank_config').all() as TankConfig[]
  const byKey = new Map(rows.map(t => [t.tank_key, t]))

  // Always report in the vessel's fixed tank display order.
  const allTanks = TANK_ORDER
    .map(key => byKey.get(key))
    .filter((t): t is TankConfig => !!t)
    .filter(t => !tankKeys || tankKeys.includes(t.tank_key))

  const results = []
  for (const tank of allTanks) {
    const robStart = getLatestTankRob(tank.tank_key, from)

    // Bunker IN within range
    const bunkerIn = (db.prepare(
      `SELECT COALESCE(SUM(quantity_mt),0) as total FROM bunker_in WHERE tank_key=? AND substr(date_commenced,1,10) BETWEEN ? AND ?`
    ).get(tank.tank_key, from, to) as { total: number }).total

    // Bunker OUT within range
    const bunkerOut = (db.prepare(
      `SELECT COALESCE(SUM(quantity_mt),0) as total FROM bunker_out WHERE tank_key=? AND substr(date_commenced,1,10) BETWEEN ? AND ?`
    ).get(tank.tank_key, from, to) as { total: number }).total

    const robEnd = getLatestTankRob(tank.tank_key, to)

    // If there are no sounding-based ROB values for this period, fall back to
    // directly-recorded consumption events (entered via the Consumption page).
    const hasSoundings = robStart > 0 || robEnd > 0
    const netConsumption = hasSoundings
      ? robStart + bunkerIn - bunkerOut - robEnd
      : (db.prepare(
          `SELECT COALESCE(SUM(amount_mt),0) as total FROM consumption_events WHERE tank_key=? AND date BETWEEN ? AND ?`
        ).get(tank.tank_key, from, to) as { total: number }).total

    results.push({
      tank_key: tank.tank_key,
      tank_name: tank.tank_name,
      category: tank.category,
      rob_start: robStart,
      bunker_in: bunkerIn,
      bunker_out: bunkerOut,
      rob_end: robEnd,
      net_consumption: netConsumption,
    })
  }
  return results
}

export function getTankConfig() {
  const db = getDb()
  const rows = db.prepare('SELECT * FROM tank_config').all() as TankConfig[]
  const byKey = new Map(rows.map(t => [t.tank_key, t]))
  return TANK_ORDER
    .map(key => byKey.get(key))
    .filter((t): t is TankConfig => !!t)
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface DailyLog {
  id: number
  date: string
  fwd_draft: number
  aft_draft: number
  trim_avg: number
  port: string
  notes: string
  created_at: string
}

export interface TankSounding {
  id: number
  log_id: number
  tank_key: string
  sounding_m: number
  density: number
  volume_m3: number
  weight_mt: number
  pct_full: number
  created_at: string
}

export interface BunkerInRecord {
  id: number
  date_commenced: string
  date_completed: string
  supplier: string
  barge_name: string
  bdn_number: string
  port_location: string
  fuel_grade: string
  density: number
  temp_c: number
  viscosity: number
  quantity_mt: number
  quantity_usgal: number
  tank_key: string
  sounding_before_m: number
  sounding_after_m: number
  rob_before_mt: number
  rob_after_mt: number
  surveyor: string
  remarks: string
  created_at: string
}

export interface BunkerOutRecord {
  id: number
  date_commenced: string
  date_completed: string
  receiving_installation: string
  installation_type: string
  port_location: string
  delivery_note: string
  fuel_grade: string
  density: number
  quantity_mt: number
  quantity_usgal: number
  tank_key: string
  sounding_before_m: number
  sounding_after_m: number
  rob_before_mt: number
  rob_after_mt: number
  authorised_by: string
  purpose: string
  remarks: string
  created_at: string
}

export interface TankConfig {
  tank_key: string
  tank_name: string
  category: string
  max_capacity_m3: number
}

export interface HistoryEvent {
  id: string
  type: 'daily' | 'bunker_in' | 'bunker_out' | 'consumption'
  date: string
  tank_key: string
  key_value: string
  details: unknown
  db_id: number
}

// ── Private Log ───────────────────────────────────────────────────────────────

export interface PrivateSounding {
  id: number
  log_id: number
  tank_key: string
  sounding_m: number
  density: number
  volume_m3: number
  weight_mt: number
  pct_full: number
}

export function getPrivateLog(date: string) {
  const db = getDb()
  const log = db.prepare('SELECT * FROM private_logs WHERE date = ?').get(date) as
    { id: number; date: string; trim_avg: number; notes: string } | undefined
  if (!log) return null
  const soundings = db.prepare('SELECT * FROM private_tank_soundings WHERE log_id = ?').all(log.id) as PrivateSounding[]
  return { ...log, soundings }
}

export function upsertPrivateLog(payload: {
  date: string
  trim_avg: number
  notes: string
  soundings: Array<{ tank_key: string; sounding_m: number; density: number; volume_m3: number; weight_mt: number; pct_full: number }>
}) {
  const db = getDb()
  const existing = db.prepare('SELECT id FROM private_logs WHERE date = ?').get(payload.date) as { id: number } | undefined

  let logId: number
  if (existing) {
    db.prepare('UPDATE private_logs SET trim_avg=?, notes=? WHERE id=?').run(payload.trim_avg, payload.notes, existing.id)
    logId = existing.id
    db.prepare('DELETE FROM private_tank_soundings WHERE log_id = ?').run(logId)
  } else {
    const r = db.prepare('INSERT INTO private_logs (date, trim_avg, notes) VALUES (?, ?, ?)').run(payload.date, payload.trim_avg, payload.notes)
    logId = r.lastInsertRowid as number
  }

  const ins = db.prepare(
    'INSERT INTO private_tank_soundings (log_id, tank_key, sounding_m, density, volume_m3, weight_mt, pct_full) VALUES (?,?,?,?,?,?,?)'
  )
  for (const s of payload.soundings) {
    ins.run(logId, s.tank_key, s.sounding_m, s.density, s.volume_m3, s.weight_mt, s.pct_full)
  }
  return logId
}
