import { NextRequest, NextResponse } from 'next/server'
import { insertBunkerIn, getBunkerInAll } from '@/lib/db'

export async function GET() {
  try {
    return NextResponse.json(getBunkerInAll())
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const id = insertBunkerIn(body)
    return NextResponse.json({ id })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
