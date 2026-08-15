import { NextRequest, NextResponse } from 'next/server'
import { getHistory } from '@/lib/db'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams
  try {
    const events = await getHistory({
      from:       sp.get('from')       ?? undefined,
      to:         sp.get('to')         ?? undefined,
      type:       sp.get('type')       ?? undefined,
      tank:       sp.get('tank')       ?? undefined,
      fuel_grade: sp.get('fuel_grade') ?? undefined,
    })
    return NextResponse.json(events)
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
