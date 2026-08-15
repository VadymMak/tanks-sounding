import { NextRequest, NextResponse } from 'next/server'
import { getLatestTankSounding } from '@/lib/db'

export async function GET(req: NextRequest) {
  const tank_key = req.nextUrl.searchParams.get('tank_key')
  const date     = req.nextUrl.searchParams.get('date')
  if (!tank_key || !date) {
    return NextResponse.json({ error: 'tank_key and date required' }, { status: 400 })
  }
  try {
    const sounding = await getLatestTankSounding(tank_key, date)
    return NextResponse.json(sounding ?? { weight_mt: 0, sounding_m: 0, volume_m3: 0, pct_full: 0 })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
