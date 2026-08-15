import { neon } from '@neondatabase/serverless'
import { TANK_ORDER } from './sounding-data'

// ── Connection ────────────────────────────────────────────────────────────────

function getDb() {
  if (!process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is not configured. Add it to your environment variables.')
  }
  return neon(process.env.DATABASE_URL)
}

// ── Daily logs ──────────────────────────────────────────────────────────────

export async function getDailyLog(date: string) {
  const sql = getDb()
  const [log] = await sql`SELECT * FROM daily_logs WHERE date = ${date}`
  if (!log) return null
  const soundings = await sql`SELECT * FROM tank_soundings WHERE log_id = ${log.id}`
  return { ...(log as DailyLog), soundings: soundings as TankSounding[] }
}

export async function upsertDailyLog(payload: {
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
  const sql = getDb()
  const [log] = await sql`
    INSERT INTO daily_logs (date, fwd_draft, aft_draft, trim_avg, port, notes)
    VALUES (${payload.date}, ${payload.fwd_draft}, ${payload.aft_draft},
            ${payload.trim_avg}, ${payload.port}, ${payload.notes})
    ON CONFLICT (date) DO UPDATE SET
      fwd_draft = EXCLUDED.fwd_draft,
      aft_draft = EXCLUDED.aft_draft,
      trim_avg  = EXCLUDED.trim_avg,
      port      = EXCLUDED.port,
      notes     = EXCLUDED.notes
    RETURNING id
  `
  const logId = log.id as number

  await sql`DELETE FROM tank_soundings WHERE log_id = ${logId}`
  for (const s of payload.soundings) {
    await sql`
      INSERT INTO tank_soundings
        (log_id, tank_key, sounding_m, density, volume_m3, weight_mt, pct_full)
      VALUES
        (${logId}, ${s.tank_key}, ${s.sounding_m}, ${s.density},
         ${s.volume_m3}, ${s.weight_mt}, ${s.pct_full})
    `
  }
  return logId
}

// ── Tank ROB ─────────────────────────────────────────────────────────────────

export async function getLatestTankRob(tankKey: string, asOfDate: string): Promise<number> {
  const sql = getDb()
  const [row] = await sql`
    SELECT ts.weight_mt
    FROM tank_soundings ts
    JOIN daily_logs dl ON dl.id = ts.log_id
    WHERE ts.tank_key = ${tankKey} AND dl.date <= ${asOfDate}
    ORDER BY dl.date DESC
    LIMIT 1
  `
  return Number(row?.weight_mt ?? 0)
}

export async function getLatestTankSounding(tankKey: string, asOfDate: string) {
  const sql = getDb()
  const [row] = await sql`
    SELECT ts.*
    FROM tank_soundings ts
    JOIN daily_logs dl ON dl.id = ts.log_id
    WHERE ts.tank_key = ${tankKey} AND dl.date <= ${asOfDate}
    ORDER BY dl.date DESC
    LIMIT 1
  `
  return (row as TankSounding) ?? null
}

// ── Bunker IN ────────────────────────────────────────────────────────────────

export async function insertBunkerIn(payload: Omit<BunkerInRecord, 'id' | 'created_at'>) {
  const sql = getDb()
  const [row] = await sql`
    INSERT INTO bunker_in (
      date_commenced, date_completed, supplier, barge_name, bdn_number,
      port_location, fuel_grade, density, temp_c, viscosity,
      quantity_mt, quantity_usgal, tank_key,
      sounding_before_m, sounding_after_m, rob_before_mt, rob_after_mt,
      surveyor, remarks
    ) VALUES (
      ${payload.date_commenced}, ${payload.date_completed}, ${payload.supplier},
      ${payload.barge_name}, ${payload.bdn_number}, ${payload.port_location},
      ${payload.fuel_grade}, ${payload.density}, ${payload.temp_c}, ${payload.viscosity},
      ${payload.quantity_mt}, ${payload.quantity_usgal}, ${payload.tank_key},
      ${payload.sounding_before_m}, ${payload.sounding_after_m},
      ${payload.rob_before_mt}, ${payload.rob_after_mt},
      ${payload.surveyor}, ${payload.remarks}
    )
    RETURNING id
  `
  return row.id as number
}

export async function getBunkerInAll() {
  const sql = getDb()
  return (await sql`SELECT * FROM bunker_in ORDER BY date_commenced DESC`) as BunkerInRecord[]
}

export async function getBunkerInById(id: number) {
  const sql = getDb()
  const [row] = await sql`SELECT * FROM bunker_in WHERE id = ${id}`
  return (row as BunkerInRecord) ?? undefined
}

export async function deleteBunkerIn(id: number) {
  const sql = getDb()
  await sql`DELETE FROM bunker_in WHERE id = ${id}`
}

// ── Bunker OUT ───────────────────────────────────────────────────────────────

export async function insertBunkerOut(payload: Omit<BunkerOutRecord, 'id' | 'created_at'>) {
  const sql = getDb()
  const [row] = await sql`
    INSERT INTO bunker_out (
      date_commenced, date_completed, receiving_installation, installation_type,
      port_location, delivery_note, fuel_grade, density,
      quantity_mt, quantity_usgal, tank_key,
      sounding_before_m, sounding_after_m, rob_before_mt, rob_after_mt,
      authorised_by, purpose, remarks
    ) VALUES (
      ${payload.date_commenced}, ${payload.date_completed},
      ${payload.receiving_installation}, ${payload.installation_type},
      ${payload.port_location}, ${payload.delivery_note},
      ${payload.fuel_grade}, ${payload.density},
      ${payload.quantity_mt}, ${payload.quantity_usgal}, ${payload.tank_key},
      ${payload.sounding_before_m}, ${payload.sounding_after_m},
      ${payload.rob_before_mt}, ${payload.rob_after_mt},
      ${payload.authorised_by}, ${payload.purpose}, ${payload.remarks}
    )
    RETURNING id
  `
  return row.id as number
}

export async function getBunkerOutAll() {
  const sql = getDb()
  return (await sql`SELECT * FROM bunker_out ORDER BY date_commenced DESC`) as BunkerOutRecord[]
}

export async function getBunkerOutById(id: number) {
  const sql = getDb()
  const [row] = await sql`SELECT * FROM bunker_out WHERE id = ${id}`
  return (row as BunkerOutRecord) ?? undefined
}

export async function deleteBunkerOut(id: number) {
  const sql = getDb()
  await sql`DELETE FROM bunker_out WHERE id = ${id}`
}

// ── History ───────────────────────────────────────────────────────────────────

export async function getHistory(filters: {
  from?: string
  to?: string
  type?: string
  tank?: string
  fuel_grade?: string
}) {
  const sql = getDb()
  const events: HistoryEvent[] = []

  const dateFrom = filters.from ?? '1900-01-01'
  const dateTo   = filters.to   ?? '9999-12-31'
  const tank      = filters.tank       ?? null
  const fuelGrade = filters.fuel_grade ?? null

  if (!filters.type || filters.type === 'daily') {
    const rows = await sql`
      SELECT dl.id, dl.date, dl.port, dl.trim_avg,
             ts.tank_key, ts.weight_mt, ts.sounding_m, ts.volume_m3
      FROM daily_logs dl
      LEFT JOIN tank_soundings ts ON ts.log_id = dl.id
      WHERE dl.date BETWEEN ${dateFrom} AND ${dateTo}
        AND (${tank}::text IS NULL OR ts.tank_key = ${tank})
      ORDER BY dl.date DESC
    ` as Array<{
      id: number; date: string; port: string; trim_avg: number
      tank_key: string; weight_mt: number; sounding_m: number; volume_m3: number
    }>

    for (const r of rows) {
      events.push({
        id: `daily-${r.id}-${r.tank_key}`,
        type: 'daily',
        date: r.date,
        tank_key: r.tank_key,
        key_value: r.weight_mt != null ? `${Number(r.weight_mt).toFixed(2)} MT` : '-',
        details: { port: r.port, trim: r.trim_avg, sounding: r.sounding_m, volume: r.volume_m3, rob: r.weight_mt },
        db_id: r.id,
      })
    }
  }

  if (!filters.type || filters.type === 'bunker_in') {
    const rows = await sql`
      SELECT * FROM bunker_in
      WHERE SUBSTR(date_commenced, 1, 10) BETWEEN ${dateFrom} AND ${dateTo}
        AND (${tank}::text      IS NULL OR tank_key   = ${tank})
        AND (${fuelGrade}::text IS NULL OR fuel_grade = ${fuelGrade})
      ORDER BY date_commenced DESC
    ` as BunkerInRecord[]

    for (const r of rows) {
      events.push({
        id: `bunker_in-${r.id}`,
        type: 'bunker_in',
        date: r.date_commenced ?? '',
        tank_key: r.tank_key,
        key_value: `+${Number(r.quantity_mt).toFixed(2)} MT`,
        details: r,
        db_id: r.id,
      })
    }
  }

  if (!filters.type || filters.type === 'bunker_out') {
    const rows = await sql`
      SELECT * FROM bunker_out
      WHERE SUBSTR(date_commenced, 1, 10) BETWEEN ${dateFrom} AND ${dateTo}
        AND (${tank}::text      IS NULL OR tank_key   = ${tank})
        AND (${fuelGrade}::text IS NULL OR fuel_grade = ${fuelGrade})
      ORDER BY date_commenced DESC
    ` as BunkerOutRecord[]

    for (const r of rows) {
      events.push({
        id: `bunker_out-${r.id}`,
        type: 'bunker_out',
        date: r.date_commenced ?? '',
        tank_key: r.tank_key,
        key_value: `-${Number(r.quantity_mt).toFixed(2)} MT`,
        details: r,
        db_id: r.id,
      })
    }
  }

  return events.sort((a, b) => (b.date > a.date ? 1 : -1))
}

// ── Consumption ───────────────────────────────────────────────────────────────

export async function insertConsumptionEvents(
  date: string,
  entries: Array<{ tank_key: string; amount_mt: number }>,
) {
  const sql = getDb()
  for (const e of entries) {
    if (e.amount_mt > 0) {
      await sql`
        INSERT INTO consumption_events (date, tank_key, amount_mt)
        VALUES (${date}, ${e.tank_key}, ${e.amount_mt})
      `
    }
  }
}

export async function getConsumption(from: string, to: string, tankKeys?: string[]) {
  const sql = getDb()
  const tankRows = (await sql`SELECT * FROM tank_config`) as TankConfig[]
  const byKey = new Map(tankRows.map(t => [t.tank_key, t]))

  const allTanks = TANK_ORDER
    .map(key => byKey.get(key))
    .filter((t): t is TankConfig => !!t)
    .filter(t => !tankKeys || tankKeys.includes(t.tank_key))

  const results = []
  for (const tank of allTanks) {
    const robStart = await getLatestTankRob(tank.tank_key, from)

    const [biRow] = await sql`
      SELECT COALESCE(SUM(quantity_mt), 0) AS total
      FROM bunker_in
      WHERE tank_key = ${tank.tank_key}
        AND SUBSTR(date_commenced, 1, 10) BETWEEN ${from} AND ${to}
    `
    const bunkerIn = Number(biRow.total)

    const [boRow] = await sql`
      SELECT COALESCE(SUM(quantity_mt), 0) AS total
      FROM bunker_out
      WHERE tank_key = ${tank.tank_key}
        AND SUBSTR(date_commenced, 1, 10) BETWEEN ${from} AND ${to}
    `
    const bunkerOut = Number(boRow.total)

    const robEnd = await getLatestTankRob(tank.tank_key, to)

    const hasSoundings = robStart > 0 || robEnd > 0
    let netConsumption: number
    if (hasSoundings) {
      netConsumption = robStart + bunkerIn - bunkerOut - robEnd
    } else {
      const [ceRow] = await sql`
        SELECT COALESCE(SUM(amount_mt), 0) AS total
        FROM consumption_events
        WHERE tank_key = ${tank.tank_key} AND date BETWEEN ${from} AND ${to}
      `
      netConsumption = Number(ceRow.total)
    }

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

export async function getTankConfig() {
  const sql = getDb()
  const rows = (await sql`SELECT * FROM tank_config`) as TankConfig[]
  const byKey = new Map(rows.map(t => [t.tank_key, t]))
  return TANK_ORDER.map(key => byKey.get(key)).filter((t): t is TankConfig => !!t)
}

// ── Private Log ───────────────────────────────────────────────────────────────

export async function getPrivateLog(date: string) {
  const sql = getDb()
  const [log] = await sql`SELECT * FROM private_logs WHERE date = ${date}` as Array<{
    id: number; date: string; trim_avg: number; notes: string
  }>
  if (!log) return null
  const soundings = (await sql`SELECT * FROM private_tank_soundings WHERE log_id = ${log.id}`) as PrivateSounding[]
  return { ...log, soundings }
}

export async function upsertPrivateLog(payload: {
  date: string
  trim_avg: number
  notes: string
  soundings: Array<{
    tank_key: string; sounding_m: number; density: number
    volume_m3: number; weight_mt: number; pct_full: number
  }>
}) {
  const sql = getDb()
  const [log] = await sql`
    INSERT INTO private_logs (date, trim_avg, notes)
    VALUES (${payload.date}, ${payload.trim_avg}, ${payload.notes})
    ON CONFLICT (date) DO UPDATE SET
      trim_avg = EXCLUDED.trim_avg,
      notes    = EXCLUDED.notes
    RETURNING id
  `
  const logId = log.id as number

  await sql`DELETE FROM private_tank_soundings WHERE log_id = ${logId}`
  for (const s of payload.soundings) {
    await sql`
      INSERT INTO private_tank_soundings
        (log_id, tank_key, sounding_m, density, volume_m3, weight_mt, pct_full)
      VALUES
        (${logId}, ${s.tank_key}, ${s.sounding_m}, ${s.density},
         ${s.volume_m3}, ${s.weight_mt}, ${s.pct_full})
    `
  }
  return logId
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
