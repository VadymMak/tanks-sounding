import { NextRequest, NextResponse } from 'next/server'
import { getConsumption, getDailyLog, upsertDailyLog, getLatestTankSounding, insertConsumptionEvents } from '@/lib/db'
import { getSounding, getAllTanks } from '@/lib/sounding-data'

const ALL_TANKS = getAllTanks()

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  const from = sp.get('from')
  const to = sp.get('to')
  if (!from || !to) return NextResponse.json({ error: 'from and to required' }, { status: 400 })

  const tanks = sp.get('tanks')
  const tankKeys = tanks ? tanks.split(',') : undefined

  try {
    const result = getConsumption(from, to, tankKeys)
    return NextResponse.json(result)
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}

// Apply manual consumption deductions to a daily log
export async function POST(req: NextRequest) {
  try {
    const body = await req.json() as {
      date: string
      entries: Array<{ tank_key: string; amount_mt: number }>
    }

    const { date, entries } = body
    if (!date || !entries?.length) {
      return NextResponse.json({ error: 'date and entries required' }, { status: 400 })
    }

    const existingLog = getDailyLog(date)

    // Build map of current soundings from today's log or latest available
    const currentSoundings: Record<string, {
      sounding_m: number; density: number; volume_m3: number; weight_mt: number; pct_full: number
    }> = {}

    if (existingLog?.soundings) {
      for (const s of existingLog.soundings) {
        currentSoundings[s.tank_key] = s
      }
    }

    // For tanks not in today's log, fetch the latest available sounding
    for (const entry of entries) {
      if (!currentSoundings[entry.tank_key]) {
        const latest = getLatestTankSounding(entry.tank_key, date)
        if (latest) currentSoundings[entry.tank_key] = latest
      }
    }

    // Apply deductions
    const trim = existingLog?.trim_avg ?? 0
    for (const entry of entries) {
      if (entry.amount_mt <= 0) continue
      const cur = currentSoundings[entry.tank_key]
      if (!cur) continue

      const newWeight = Math.max(0, cur.weight_mt - entry.amount_mt)
      const density = cur.density || 0.863
      const newVolume = density > 0 ? newWeight / density : 0
      const newSounding = getSounding(entry.tank_key, newVolume)
      const tank = ALL_TANKS.find(t => t.key === entry.tank_key)
      const pct = tank && tank.maxCapacity > 0 ? (newVolume / tank.maxCapacity) * 100 : 0

      currentSoundings[entry.tank_key] = {
        sounding_m: newSounding,
        density,
        volume_m3: newVolume,
        weight_mt: newWeight,
        pct_full: pct,
      }
    }

    // Always record raw consumption events so the report can fall back to them
    // when there is no sounding-based ROB data for the period.
    insertConsumptionEvents(date, entries)

    // Save updated log only when we have prior sounding data to deduct from.
    if (Object.keys(currentSoundings).length > 0) {
      upsertDailyLog({
        date,
        fwd_draft: existingLog?.fwd_draft ?? 0,
        aft_draft: existingLog?.aft_draft ?? 0,
        trim_avg: trim,
        port: existingLog?.port ?? '',
        notes: existingLog?.notes ?? '',
        soundings: Object.entries(currentSoundings).map(([tank_key, s]) => ({
          tank_key, ...s,
        })),
      })
    }

    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
