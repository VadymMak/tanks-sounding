'use client'

import { useState, useEffect, useCallback } from 'react'
import { format } from 'date-fns'
import TopBar from '@/components/TopBar'
import TankCard, { TankCardData } from '@/components/TankCard'
import { getVolume, getSounding, getAllTanks, CATEGORY_DENSITY } from '@/lib/sounding-data'
import { Input } from '@/components/ui/input'

const TODAY = format(new Date(), 'yyyy-MM-dd')
const LS_KEY = `hernit-draft-${TODAY}`

interface DraftState {
  port: string
  fwdDraft: string
  aftDraft: string
  notes: string
  soundings: Record<string, { sounding: string; density: string }>
}

const ALL_TANKS = getAllTanks()
const DO_TANKS = ALL_TANKS.filter(t => t.category === 'Diesel Oil')

// Grid layout: 3 cols (PORT | CENTER | STBD) × 4 rows (FWD→AFT)
// [col, row]
const DO_GRID: Record<string, [number, number]> = {
  'SERVICE':  [1, 1],  // FWD Port  — NO.2 FO SERV TK
  'SETTLING': [3, 1],  // FWD Stbd  — NO.1 FO SERV TK
  '1 Port':   [1, 2],
  'DRAIN':    [2, 2],
  '1 Stbd':   [3, 2],
  '2 PORT':   [1, 3],
  'Overflow': [2, 3],
  '2 STBD':   [3, 3],
  '3 PORT':   [1, 4],
  '3 CENTER': [2, 4],
  '3 STBD':   [3, 4],
}

function defaultDensity(category: string) {
  return CATEGORY_DENSITY[category] ?? 0.863
}

function initSoundings(): DraftState['soundings'] {
  const s: DraftState['soundings'] = {}
  for (const t of ALL_TANKS) {
    s[t.key] = { sounding: '', density: String(defaultDensity(t.category)) }
  }
  return s
}

export default function DailySoundingPage() {
  const [draft, setDraft] = useState<DraftState>({
    port: '', fwdDraft: '', aftDraft: '', notes: '', soundings: initSoundings()
  })
  const [mounted, setMounted] = useState(false)
  const [yesterdayRobs, setYesterdayRobs] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    setMounted(true)
    try {
      const raw = localStorage.getItem(LS_KEY)
      if (raw) setDraft(JSON.parse(raw))
    } catch {}
  }, [])

  useEffect(() => {
    async function fetchYesterday() {
      const yesterday = format(new Date(Date.now() - 86400000), 'yyyy-MM-dd')
      try {
        const res = await fetch(`/api/daily-log?date=${yesterday}`)
        if (res.ok) {
          const log = await res.json()
          if (log?.soundings) {
            const robs: Record<string, number> = {}
            for (const s of log.soundings) robs[s.tank_key] = s.weight_mt
            setYesterdayRobs(robs)
          }
        }
      } catch {}
    }
    fetchYesterday()
  }, [])

  const saveDraft = useCallback((d: DraftState) => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(d)) } catch {}
  }, [])

  function updateDraft(patch: Partial<DraftState>) {
    setDraft(prev => {
      const next = { ...prev, ...patch }
      saveDraft(next)
      return next
    })
  }

  const trim = (() => {
    const fwd = parseFloat(draft.fwdDraft)
    const aft = parseFloat(draft.aftDraft)
    if (!isNaN(fwd) && !isNaN(aft)) return aft - fwd
    return null
  })()

  function getTankCalc(tankKey: string) {
    const entry = draft.soundings[tankKey]
    if (!entry) return { volume_m3: 0, weight_mt: 0, pct_full: 0 }
    const s = parseFloat(entry.sounding)
    const d = parseFloat(entry.density)
    if (isNaN(s) || isNaN(d) || s <= 0) return { volume_m3: 0, weight_mt: 0, pct_full: 0 }
    const tank = ALL_TANKS.find(t => t.key === tankKey)!
    const vol = getVolume(tankKey, s, trim ?? 0)
    const wt = vol * d
    const pct = tank.maxCapacity > 0 ? (vol / tank.maxCapacity) * 100 : 0
    return { volume_m3: vol, weight_mt: wt, pct_full: pct }
  }

  function handleTankChange(tankKey: string, sounding: number, density: number) {
    setDraft(prev => {
      const next = {
        ...prev,
        soundings: { ...prev.soundings, [tankKey]: { sounding: String(sounding), density: String(density) } }
      }
      saveDraft(next)
      return next
    })
  }

  function handleDeduct(tankKey: string, amountMt: number) {
    const entry = draft.soundings[tankKey]
    const s = parseFloat(entry?.sounding ?? '')
    const d = parseFloat(entry?.density ?? '')
    if (isNaN(s) || isNaN(d)) return
    const currentVol = getVolume(tankKey, s, trim ?? 0)
    const newWt = Math.max(0, currentVol * d - amountMt)
    const newVol = d > 0 ? newWt / d : 0
    const newSounding = getSounding(tankKey, newVol, trim ?? 0)
    setDraft(prev => {
      const next = {
        ...prev,
        soundings: { ...prev.soundings, [tankKey]: { sounding: newSounding.toFixed(3), density: String(d) } }
      }
      saveDraft(next)
      return next
    })
  }

  const doCardData: TankCardData[] = DO_TANKS.map(t => {
    const entry = draft.soundings[t.key] ?? { sounding: '', density: String(defaultDensity(t.category)) }
    const calc = getTankCalc(t.key)
    return {
      tankKey: t.key,
      tankName: t.tankName,
      category: t.category,
      maxCapacity: t.maxCapacity,
      sounding_m: parseFloat(entry.sounding) || 0,
      density: parseFloat(entry.density) || defaultDensity(t.category),
      ...calc,
      yesterdayRob: yesterdayRobs[t.key],
    }
  })

  const totalDO = doCardData.reduce((s, t) => s + t.weight_mt, 0)
  const entered = doCardData.filter(t => t.sounding_m > 0).length
  const consumption24h = doCardData.reduce((sum, t) => {
    if (t.yesterdayRob !== undefined) return sum + Math.max(0, t.yesterdayRob - t.weight_mt)
    return sum
  }, 0)

  async function handleSave() {
    setSaving(true)
    try {
      const soundings = doCardData
        .filter(t => t.sounding_m > 0)
        .map(t => ({
          tank_key: t.tankKey, sounding_m: t.sounding_m, density: t.density,
          volume_m3: t.volume_m3, weight_mt: t.weight_mt, pct_full: t.pct_full,
        }))
      await fetch('/api/daily-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: TODAY, fwd_draft: parseFloat(draft.fwdDraft) || 0,
          aft_draft: parseFloat(draft.aftDraft) || 0, trim_avg: trim ?? 0,
          port: draft.port, notes: draft.notes, soundings,
        }),
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } finally {
      setSaving(false)
    }
  }

  if (!mounted) return null

  return (
    <div className="flex flex-col gap-6">
      <TopBar
        port={draft.port}
        trim={trim}
        date={TODAY}
        onPortChange={p => updateDraft({ port: p })}
      />

      {/* Step 1 */}
      <section className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <h2 className="text-slate-300 text-sm font-semibold mb-3 uppercase tracking-wide">
          Step 1 — Vessel Draft
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="text-xs text-slate-400">Fwd Draft (m)</label>
            <Input value={draft.fwdDraft} onChange={e => updateDraft({ fwdDraft: e.target.value })}
              className="bg-slate-700 border-slate-600 text-white mt-1" placeholder="5.20" />
          </div>
          <div>
            <label className="text-xs text-slate-400">Aft Draft (m)</label>
            <Input value={draft.aftDraft} onChange={e => updateDraft({ aftDraft: e.target.value })}
              className="bg-slate-700 border-slate-600 text-white mt-1" placeholder="6.80" />
          </div>
          <div>
            <label className="text-xs text-slate-400">Trim (calculated)</label>
            <div className="mt-1 h-10 flex items-center px-3 rounded-md bg-slate-900 border border-slate-700">
              <span className={`font-mono text-sm font-semibold ${trim !== null ? 'text-emerald-400' : 'text-slate-500'}`}>
                {trim !== null ? `${trim.toFixed(3)} m` : '—'}
              </span>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400">Notes</label>
            <Input value={draft.notes} onChange={e => updateDraft({ notes: e.target.value })}
              className="bg-slate-700 border-slate-600 text-white mt-1" placeholder="Optional…" />
          </div>
        </div>
      </section>

      {/* Step 2 — Tank grid matching ship's FO Cargo diagram */}
      <section>
        <h2 className="text-slate-300 text-sm font-semibold uppercase tracking-wide mb-3">
          Step 2 — Diesel Oil Tank Soundings
        </h2>

        {/* FWD label */}
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider">↑ FWD</span>
          <div className="flex-1 h-px bg-slate-700" />
        </div>

        {/* Column headers: PORT | CENTER | STBD */}
        <div
          className="grid gap-3 mb-1"
          style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}
        >
          {['Port', 'Center', 'Starboard'].map(label => (
            <div key={label} className="text-center text-[10px] text-slate-500 uppercase tracking-wider py-0.5">
              {label}
            </div>
          ))}
        </div>

        {/* Tank cards with explicit grid positioning */}
        <div
          className="gap-3"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, 1fr)',
            gridTemplateRows: 'repeat(4, auto)',
          }}
        >
          {doCardData.map(t => {
            const [col, row] = DO_GRID[t.tankKey] ?? [1, 1]
            return (
              <div key={t.tankKey} style={{ gridColumn: col, gridRow: row }}>
                <TankCard data={t} trim={trim ?? 0} onChange={handleTankChange} onDeduct={handleDeduct} />
              </div>
            )
          })}
        </div>

        {/* AFT label */}
        <div className="flex items-center gap-2 mt-2">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider">↓ AFT</span>
          <div className="flex-1 h-px bg-slate-700" />
        </div>
      </section>

      {/* Step 3 */}
      <section className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <h2 className="text-slate-300 text-sm font-semibold mb-3 uppercase tracking-wide">
          Step 3 — Summary &amp; Save
        </h2>
        <div className="grid grid-cols-3 gap-3 mb-4">
          <div className="bg-slate-900 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-400">Total DO ROB</p>
            <p className="text-lg font-bold font-mono text-amber-400">{totalDO.toFixed(2)} MT</p>
          </div>
          <div className="bg-slate-900 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-400">24h Consumption</p>
            <p className="text-lg font-bold font-mono text-red-400">{consumption24h.toFixed(2)} MT</p>
          </div>
          <div className="bg-slate-900 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-400">Tanks Entered</p>
            <p className="text-lg font-bold font-mono text-slate-300">{entered} / {DO_TANKS.length}</p>
          </div>
        </div>
        <button onClick={handleSave} disabled={saving}
          className={`w-full py-3 rounded-lg font-semibold text-sm transition-colors ${
            saved ? 'bg-emerald-700 text-white' : 'bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-50'
          }`}>
          {saving ? 'Saving…' : saved ? '✓ Saved to database' : `Save Daily Log — ${TODAY}`}
        </button>
      </section>
    </div>
  )
}
