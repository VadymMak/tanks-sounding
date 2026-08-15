'use client'

import { useState, useEffect } from 'react'
import { format } from 'date-fns'
import { Input } from '@/components/ui/input'
import DualResult from '@/components/DualResult'
import TankPreview from '@/components/TankPreview'
import BunkerHistoryLog, { BunkerHistoryItem } from '@/components/BunkerHistoryLog'
import { getSounding, getAllTanks, getBunkerableTanks, DEFAULT_BUNKER_DENSITY } from '@/lib/sounding-data'
import { VESSEL_NAME, FUEL_GRADES, mtToUsGal } from '@/lib/vessel'
import { AlertTriangle } from 'lucide-react'

function nowLocal() {
  return format(new Date(), "yyyy-MM-dd'T'HH:mm")
}
const ALL_TANKS = getAllTanks()
const DELIVERABLE_TANKS = getBunkerableTanks()
const INSTALL_TYPES = ['Vessel STS', 'Shore tank', 'Barge', 'Platform', 'Own vessel transfer']
const PURPOSES = ['STS transfer', 'Shore delivery', 'Emergency supply', 'Return to supplier', 'Internal transfer']

interface TankRob { weight_mt: number; sounding_m: number; volume_m3: number }

export default function BunkerOutPage() {
  const [form, setForm] = useState({
    receiving_installation: '', installation_type: INSTALL_TYPES[0],
    port_location: '', delivery_note: '', date_commenced: '', date_completed: '',
    authorised_by: '', fuel_grade: FUEL_GRADES[0], density: String(DEFAULT_BUNKER_DENSITY),
    quantity_mt: '', tank_key: '', purpose: PURPOSES[0], remarks: '',
  })
  const [tankRobs, setTankRobs] = useState<Record<string, TankRob>>({})
  const [saving, setSaving] = useState(false)
  const [records, setRecords] = useState<BunkerHistoryItem[]>([])

  useEffect(() => {
    loadRecords()
    fetchTankRobs()
    const now = nowLocal()
    setForm(p => ({ ...p, date_commenced: now, date_completed: now }))
  }, [])

  async function fetchTankRobs() {
    const today = format(new Date(), 'yyyy-MM-dd')
    const robs: Record<string, TankRob> = {}
    await Promise.all(ALL_TANKS.map(async t => {
      try {
        const res = await fetch(`/api/tank-rob?tank_key=${encodeURIComponent(t.key)}&date=${today}`)
        if (res.ok) robs[t.key] = await res.json()
      } catch {}
    }))
    setTankRobs(robs)
  }

  async function loadRecords() {
    try {
      const res = await fetch('/api/bunker-out')
      if (res.ok) {
        const data = await res.json()
        setRecords(data.map((r: Record<string, unknown>) => ({
          id: r.id, date: String(r.date_commenced ?? ''), tank_key: String(r.tank_key ?? ''),
          quantity_mt: Number(r.quantity_mt), quantity_usgal: Number(r.quantity_usgal),
          fuel_grade: String(r.fuel_grade ?? ''), receiving_installation: String(r.receiving_installation ?? ''),
          delivery_note: String(r.delivery_note ?? ''),
        })))
      }
    } catch {}
  }

  function set(key: string, val: string) { setForm(p => ({ ...p, [key]: val })) }

  const qty = parseFloat(form.quantity_mt) || 0
  const density = parseFloat(form.density) || 0
  const usGal = qty > 0 && density > 0 ? mtToUsGal(qty, density) : null
  const mt = qty > 0 ? qty : null

  const currentRob = form.tank_key ? tankRobs[form.tank_key] : null
  const currentTank = ALL_TANKS.find(t => t.key === form.tank_key)

  const robBefore = currentRob?.weight_mt ?? null
  const soundBefore = currentRob?.sounding_m ?? null
  const volBefore = currentRob?.volume_m3 ?? null

  let robAfter: number | null = null
  let volAfter: number | null = null
  let soundAfter: number | null = null
  let insufficient = false

  if (currentTank && robBefore !== null && qty > 0 && density > 0) {
    insufficient = qty > robBefore
    const newWt = Math.max(0, robBefore - qty)
    volAfter = density > 0 ? newWt / density : 0
    soundAfter = getSounding(form.tank_key, volAfter)
    robAfter = newWt
  }

  async function handleSubmit() {
    if (!form.tank_key || !qty || insufficient) return
    setSaving(true)
    try {
      await fetch('/api/bunker-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          density: parseFloat(form.density),
          quantity_mt: qty,
          quantity_usgal: usGal ?? 0,
          sounding_before_m: soundBefore ?? 0,
          sounding_after_m: soundAfter ?? 0,
          rob_before_mt: robBefore ?? 0,
          rob_after_mt: robAfter ?? 0,
        }),
      })
      await loadRecords()
      await fetchTankRobs()
      setForm(p => ({ ...p, receiving_installation: '', delivery_note: '', quantity_mt: '', remarks: '' }))
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(ids: number[]) {
    await Promise.all(ids.map(id => fetch(`/api/bunker-out/${id}`, { method: 'DELETE' })))
    await loadRecords()
    await fetchTankRobs()
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="bg-red-950 border border-red-800 rounded-lg px-5 py-4">
        <h1 className="text-red-300 text-xl font-bold tracking-wide">Bunker OUT — Delivering</h1>
        <p className="text-red-600 text-sm mt-0.5">{VESSEL_NAME} · Record fuel delivered / transferred</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Form */}
        <div className="xl:col-span-2 flex flex-col gap-4">
          {/* Installation details */}
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <h3 className="text-sm text-red-400 font-semibold mb-3 uppercase tracking-wide">Delivery Details</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Receiving Installation</label>
                <Input value={form.receiving_installation} onChange={e => set('receiving_installation', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Installation Type</label>
                <select value={form.installation_type} onChange={e => set('installation_type', e.target.value)}
                  className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
                  {INSTALL_TYPES.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Port / Location</label>
                <Input value={form.port_location} onChange={e => set('port_location', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Delivery Note Ref</label>
                <Input value={form.delivery_note} onChange={e => set('delivery_note', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Date &amp; Time Commenced</label>
                <Input type="datetime-local" value={form.date_commenced}
                  onChange={e => set('date_commenced', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Date &amp; Time Completed</label>
                <Input type="datetime-local" value={form.date_completed}
                  onChange={e => set('date_completed', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Authorised By</label>
                <Input value={form.authorised_by} onChange={e => set('authorised_by', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Purpose</label>
                <select value={form.purpose} onChange={e => set('purpose', e.target.value)}
                  className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
                  {PURPOSES.map(p => <option key={p}>{p}</option>)}
                </select>
              </div>
            </div>
          </div>

          {/* Fuel details */}
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <h3 className="text-sm text-red-400 font-semibold mb-3 uppercase tracking-wide">Fuel Details</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-400">Fuel Grade</label>
                <select value={form.fuel_grade} onChange={e => set('fuel_grade', e.target.value)}
                  className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
                  {FUEL_GRADES.map(g => <option key={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Quantity (MT)</label>
                <Input value={form.quantity_mt} onChange={e => set('quantity_mt', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="0.000" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Density (t/m³)</label>
                <Input value={form.density} onChange={e => set('density', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
            </div>
            <div className="mt-4">
              <DualResult mt={mt} usGal={usGal} negative label="Delivering" />
            </div>
          </div>

          {/* Tank selection */}
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <h3 className="text-sm text-red-400 font-semibold mb-3 uppercase tracking-wide">Delivering From Tank</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Select Tank</label>
                <select value={form.tank_key} onChange={e => set('tank_key', e.target.value)}
                  className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
                  <option value="">— Select tank —</option>
                  {DELIVERABLE_TANKS.map(t => (
                    <option key={t.key} value={t.key}>
                      {t.tankName} (ROB: {tankRobs[t.key]?.weight_mt?.toFixed(1) ?? '?'} MT)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">Remarks</label>
                <Input value={form.remarks} onChange={e => set('remarks', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="Optional" />
              </div>
            </div>

            {insufficient && (
              <div className="mt-3 flex items-center gap-2 bg-red-950 border border-red-800 rounded-lg px-3 py-2">
                <AlertTriangle size={16} className="text-red-400 shrink-0" />
                <span className="text-red-300 text-sm">
                  Insufficient stock — ROB is only {robBefore?.toFixed(2)} MT
                </span>
              </div>
            )}

            {form.tank_key && (
              <div className="mt-3">
                <TankPreview
                  soundingBefore={soundBefore} soundingAfter={soundAfter}
                  robBefore={robBefore} robAfter={robAfter}
                  volBefore={volBefore} volAfter={volAfter}
                />
              </div>
            )}
          </div>

          <button onClick={handleSubmit} disabled={saving || !form.tank_key || !qty || insufficient}
            className="w-full py-3 rounded-lg font-semibold text-sm bg-red-700 hover:bg-red-600 text-white disabled:opacity-40 transition-colors">
            {saving ? 'Saving…' : 'Confirm Bunker OUT'}
          </button>
        </div>

        {/* Report preview */}
        <div className="bg-slate-900 border border-slate-700 rounded-lg p-4 h-fit">
          <h3 className="text-sm text-slate-400 font-semibold mb-3 uppercase tracking-wide">Report Preview</h3>
          <div className="flex flex-col gap-2 text-xs">
            {[
              ['Vessel', VESSEL_NAME],
              ['Date Commenced', form.date_commenced],
              ['Date Completed', form.date_completed],
              ['Receiving Installation', form.receiving_installation],
              ['Installation Type', form.installation_type],
              ['Port / Location', form.port_location],
              ['Delivery Note', form.delivery_note],
              ['Fuel Grade', form.fuel_grade],
              ['Quantity MT', mt ? `-${mt.toFixed(3)}` : '—'],
              ['Quantity US Gal', usGal ? `-${usGal.toFixed(0)}` : '—'],
              ['Density', form.density],
              ['Delivering Tank', form.tank_key || '—'],
              ['ROB Before', robBefore?.toFixed(3) ?? '—'],
              ['ROB After', robAfter?.toFixed(3) ?? '—'],
              ['Sounding Before', soundBefore?.toFixed(3) ?? '—'],
              ['Sounding After', soundAfter?.toFixed(3) ?? '—'],
              ['Authorised By', form.authorised_by || '—'],
              ['Purpose', form.purpose],
              ['Remarks', form.remarks || '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-slate-800 pb-1">
                <span className="text-slate-500">{k}</span>
                <span className="text-slate-200 text-right">{v}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* History */}
      <div>
        <h2 className="text-slate-300 text-sm font-semibold mb-3 uppercase tracking-wide">Bunker OUT History</h2>
        <BunkerHistoryLog items={records} type="out" onDelete={handleDelete} />
      </div>
    </div>
  )
}
