import { NextRequest, NextResponse } from 'next/server'
import { getBunkerOutById, deleteBunkerOut } from '@/lib/db'

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const id = parseInt(params.id)
    const record = await getBunkerOutById(id)
    if (!record) return NextResponse.json({ error: 'not found' }, { status: 404 })
    await deleteBunkerOut(id)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
