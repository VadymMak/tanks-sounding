import { NextRequest, NextResponse } from 'next/server'
import { getPrivateLog, upsertPrivateLog } from '@/lib/db'

const PASSWORD = process.env.PRIVATE_PASSWORD ?? 'BRILLIANCE'

function auth(req: NextRequest) {
  return req.headers.get('x-pw') === PASSWORD
}

export async function GET(req: NextRequest) {
  if (!auth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const date = req.nextUrl.searchParams.get('date')
  if (!date) return NextResponse.json({ error: 'date required' }, { status: 400 })
  try {
    return NextResponse.json(await getPrivateLog(date) ?? null)
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  if (!auth(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  try {
    const body = await req.json()
    await upsertPrivateLog(body)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
