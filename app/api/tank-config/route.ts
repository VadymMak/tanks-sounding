import { NextResponse } from 'next/server'
import { getTankConfig } from '@/lib/db'

export async function GET() {
  try {
    return NextResponse.json(getTankConfig())
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
