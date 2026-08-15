import { NextRequest, NextResponse } from 'next/server'
import { neon } from '@neondatabase/serverless'
import soundingJson from '@/sounding_data.json'

// One-time schema initialisation. Protect with SETUP_SECRET env var.
// Call once after deploying: POST /api/setup  with header x-setup-secret: <your-secret>
export async function POST(req: NextRequest) {
  const secret = process.env.SETUP_SECRET
  if (!secret || req.headers.get('x-setup-secret') !== secret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ error: 'DATABASE_URL not set' }, { status: 500 })
  }

  const sql = neon(process.env.DATABASE_URL)

  try {
    await sql`
      CREATE TABLE IF NOT EXISTS daily_logs (
        id         SERIAL PRIMARY KEY,
        date       TEXT NOT NULL UNIQUE,
        fwd_draft  REAL,
        aft_draft  REAL,
        trim_avg   REAL,
        port       TEXT,
        notes      TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS tank_soundings (
        id         SERIAL PRIMARY KEY,
        log_id     INTEGER NOT NULL REFERENCES daily_logs(id) ON DELETE CASCADE,
        tank_key   TEXT NOT NULL,
        sounding_m REAL,
        density    REAL,
        volume_m3  REAL,
        weight_mt  REAL,
        pct_full   REAL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS consumption_events (
        id         SERIAL PRIMARY KEY,
        date       TEXT NOT NULL,
        tank_key   TEXT NOT NULL,
        amount_mt  REAL,
        notes      TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS bunker_in (
        id                SERIAL PRIMARY KEY,
        date_commenced    TEXT,
        date_completed    TEXT,
        supplier          TEXT,
        barge_name        TEXT,
        bdn_number        TEXT,
        port_location     TEXT,
        fuel_grade        TEXT,
        density           REAL,
        temp_c            REAL,
        viscosity         REAL,
        quantity_mt       REAL,
        quantity_usgal    REAL,
        tank_key          TEXT,
        sounding_before_m REAL,
        sounding_after_m  REAL,
        rob_before_mt     REAL,
        rob_after_mt      REAL,
        surveyor          TEXT,
        remarks           TEXT,
        created_at        TIMESTAMPTZ DEFAULT NOW()
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS bunker_out (
        id                     SERIAL PRIMARY KEY,
        date_commenced         TEXT,
        date_completed         TEXT,
        receiving_installation TEXT,
        installation_type      TEXT,
        port_location          TEXT,
        delivery_note          TEXT,
        fuel_grade             TEXT,
        density                REAL,
        quantity_mt            REAL,
        quantity_usgal         REAL,
        tank_key               TEXT,
        sounding_before_m      REAL,
        sounding_after_m       REAL,
        rob_before_mt          REAL,
        rob_after_mt           REAL,
        authorised_by          TEXT,
        purpose                TEXT,
        remarks                TEXT,
        created_at             TIMESTAMPTZ DEFAULT NOW()
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS tank_config (
        tank_key        TEXT PRIMARY KEY,
        tank_name       TEXT,
        category        TEXT,
        max_capacity_m3 REAL
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS private_logs (
        id         SERIAL PRIMARY KEY,
        date       TEXT NOT NULL UNIQUE,
        trim_avg   REAL DEFAULT 0,
        notes      TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `

    await sql`
      CREATE TABLE IF NOT EXISTS private_tank_soundings (
        id         SERIAL PRIMARY KEY,
        log_id     INTEGER NOT NULL REFERENCES private_logs(id) ON DELETE CASCADE,
        tank_key   TEXT NOT NULL,
        sounding_m REAL,
        density    REAL,
        volume_m3  REAL,
        weight_mt  REAL,
        pct_full   REAL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      )
    `

    // Seed tank_config from sounding_data.json
    const tanks = (soundingJson as {
      tanks: Record<string, { tankName: string; category: string; maxCapacity: number }>
    }).tanks

    for (const [key, tank] of Object.entries(tanks)) {
      await sql`
        INSERT INTO tank_config (tank_key, tank_name, category, max_capacity_m3)
        VALUES (${key}, ${tank.tankName}, ${tank.category}, ${tank.maxCapacity})
        ON CONFLICT (tank_key) DO UPDATE SET
          tank_name       = EXCLUDED.tank_name,
          category        = EXCLUDED.category,
          max_capacity_m3 = EXCLUDED.max_capacity_m3
      `
    }

    return NextResponse.json({ ok: true, message: 'Schema and tank config initialised' })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
