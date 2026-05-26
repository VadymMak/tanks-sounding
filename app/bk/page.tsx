'use client'

import { useState, useEffect, useCallback } from 'react'
import { format } from 'date-fns'
import { Input } from '@/components/ui/input'
import { getVolume, getSounding, getAllTanks, CATEGORY_DENSITY } from '@/lib/sounding-data'
import { Lock, Eye, EyeOff, Save, CheckCircle2 } from 'lucide-react'

// ── Config ────────────────────────────────────────────────────────────────────
const PASSWORD = 'BRILLIANCE'
const TODAY = format(new Date(), 'yyyy-MM-dd')

const DO_TANKS = getAllTanks().filter(t => t.category === 'Diesel Oil')
const DEFAULT_DENSITY = CATEGORY_DENSITY['Diesel Oil'] ?? 0.863

const DO_GRID: Record<string, [number, number]> = {
  'SERVICE':  [1, 1],
  'SETTLING': [3, 1],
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

// ── Types ─────────────────────────────────────────────────────────────────────
interface TankEntry {
  sounding: string
  mt: string
  density: string
  volume_m3: number
  pct_full: number
}

function emptyEntry(): TankEntry {
  return { sounding: '', mt: '', density: String(DEFAULT_DENSITY), volume_m3: 0, pct_full: 0 }
}

function initDraft(): Record<string, TankEntry> {
  const d: Record<string, TankEntry> = {}
  for (const t of DO_TANKS) d[t.key] = emptyEntry()
  return d
}

// ── Component ─────────────────────────────────────────────────────────────────
export default function PrivatePage() {
  const [unlocked, setUnlocked] = useState(false)
  const [pwInput, setPwInput]   = useState('')
  const [showPw, setShowPw]     = useState(false)
  const [pwError, setPwError]   = useState(false)

  const [date, setDate]         = useState(TODAY)
  const [fwdDraft, setFwdDraft] = useState('')
  const [aftDraft, setAftDraft] = useState('')
  const [notes, setNotes]       = useState('')
  const [draft, setDraft]       = useState<Record<string, TankEntry>>(initDraft)
  const [officialRobs, setOfficialRobs] = useState<Record<string, number>>({})
  const [saving, setSaving]     = useState(false)
  const [saved, setSaved]       = useState(false)
  const [mounted, setMounted]   = useState(false)

  useEffect(() => {
    setMounted(true)
    if (sessionStorage.getItem('bk-unlocked') === 'yes') setUnlocked(true)
  }, [])

  const trim = (() => {
    const fwd = parseFloat(fwdDraft)
    const aft = parseFloat(aftDraft)
    return (!isNaN(fwd) && !isNaN(aft)) ? aft - fwd : 0
  })()

  // Load private log + official log for selected date
  const loadDate = useCallback(async (d: string, pw: string) => {
    try {
      const headers = { 'x-pw': pw }
      const [privRes, offRes] = await Promise.all([
        fetch(`/api/private-log?date=${d}`, { headers }),
        fetch(`/api/daily-log?date=${d}`),
      ])

      // Official ROBs
      if (offRes.ok) {
        const off = await offRes.json()
        const robs: Record<string, number> = {}
        if (off?.soundings) for (const s of off.soundings) robs[s.tank_key] = s.weight_mt
        setOfficialRobs(robs)
      }

      // Private log
      const newDraft = initDraft()
      if (privRes.ok) {
        const priv = await privRes.json()
        if (priv?.soundings) {
          for (const s of priv.soundings) {
            if (newDraft[s.tank_key]) {
              newDraft[s.tank_key] = {
                sounding: s.sounding_m > 0 ? s.sounding_m.toFixed(3) : '',
                mt: s.weight_mt > 0 ? s.weight_mt.toFixed(3) : '',
                density: String(s.density || DEFAULT_DENSITY),
                volume_m3: s.volume_m3,
                pct_full: s.pct_full,
              }
            }
          }
        }
      }
      setDraft(newDraft)
    } catch {}
  }, [])

  function unlock() {
    if (pwInput === PASSWORD) {
      setUnlocked(true)
      setPwError(false)
      sessionStorage.setItem('bk-unlocked', 'yes')
      loadDate(date, PASSWORD)
    } else {
      setPwError(true)
    }
  }

  useEffect(() => {
    if (unlocked) loadDate(date, PASSWORD)
  }, [date, unlocked, loadDate])

  // ── Bidirectional input handlers ──────────────────────────────────────────
  function handleSoundingChange(key: string, val: string) {
    const s = parseFloat(val)
    const density = parseFloat(draft[key].density) || DEFAULT_DENSITY
    const tank = DO_TANKS.find(t => t.key === key)!
    if (!isNaN(s) && s > 0) {
      const vol = getVolume(key, s, trim)
      const mt = vol * density
      const pct = tank.maxCapacity > 0 ? (vol / tank.maxCapacity) * 100 : 0
      setDraft(p => ({ ...p, [key]: { ...p[key], sounding: val, mt: mt.toFixed(3), volume_m3: vol, pct_full: pct } }))
    } else {
      setDraft(p => ({ ...p, [key]: { ...p[key], sounding: val, mt: '', volume_m3: 0, pct_full: 0 } }))
    }
  }

  function handleMtChange(key: string, val: string) {
    const mt = parseFloat(val)
    const density = parseFloat(draft[key].density) || DEFAULT_DENSITY
    const tank = DO_TANKS.find(t => t.key === key)!
    if (!isNaN(mt) && mt > 0 && density > 0) {
      const vol = mt / density
      const snd = getSounding(key, vol, trim)
      const pct = tank.maxCapacity > 0 ? (vol / tank.maxCapacity) * 100 : 0
      setDraft(p => ({ ...p, [key]: { ...p[key], mt: val, sounding: snd.toFixed(3), volume_m3: vol, pct_full: pct } }))
    } else {
      setDraft(p => ({ ...p, [key]: { ...p[key], mt: val, sounding: '', volume_m3: 0, pct_full: 0 } }))
    }
  }

  function handleDensityChange(key: string, val: string) {
    setDraft(p => {
      const entry = { ...p[key], density: val }
      // Recalculate from sounding if available
      const s = parseFloat(entry.sounding)
      const density = parseFloat(val) || DEFAULT_DENSITY
      const tank = DO_TANKS.find(t => t.key === key)!
      if (!isNaN(s) && s > 0) {
        const vol = getVolume(key, s, trim)
        const mt = vol * density
        const pct = tank.maxCapacity > 0 ? (vol / tank.maxCapacity) * 100 : 0
        return { ...p, [key]: { ...entry, mt: mt.toFixed(3), volume_m3: vol, pct_full: pct } }
      }
      return { ...p, [key]: entry }
    })
  }

  // ── Save ──────────────────────────────────────────────────────────────────
  async function handleSave() {
    setSaving(true)
    try {
      const soundings = DO_TANKS
        .filter(t => parseFloat(draft[t.key].sounding) > 0 || parseFloat(draft[t.key].mt) > 0)
        .map(t => ({
          tank_key: t.key,
          sounding_m: parseFloat(draft[t.key].sounding) || 0,
          density: parseFloat(draft[t.key].density) || DEFAULT_DENSITY,
          volume_m3: draft[t.key].volume_m3,
          weight_mt: parseFloat(draft[t.key].mt) || 0,
          pct_full: draft[t.key].pct_full,
        }))
      await fetch('/api/private-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-pw': PASSWORD },
        body: JSON.stringify({ date, trim_avg: trim, notes, soundings }),
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 3000)
    } finally {
      setSaving(false)
    }
  }

  // ── CE totals ─────────────────────────────────────────────────────────────
  const privateTotalMt = DO_TANKS.reduce((s, t) => s + (parseFloat(draft[t.key].mt) || 0), 0)
  const officialTotalMt = DO_TANKS.reduce((s, t) => s + (officialRobs[t.key] || 0), 0)
  const extraMt = privateTotalMt - officialTotalMt

  if (!mounted) return null

  // ── Password screen ───────────────────────────────────────────────────────
  if (!unlocked) {
    return (
      <div className="min-h-[80vh] flex items-center justify-center">
        <div className="bg-slate-800 border border-slate-700 rounded-xl p-8 w-full max-w-sm shadow-2xl">
          <div className="flex items-center gap-3 mb-6">
            <div className="p-2 bg-amber-900/40 rounded-lg">
              <Lock size={20} className="text-amber-400" />
            </div>
            <div>
              <h1 className="text-white font-bold text-lg">Private Log</h1>
              <p className="text-slate-400 text-xs">Restricted access — enter password</p>
            </div>
          </div>
          <div className="relative mb-3">
            <Input
              type={showPw ? 'text' : 'password'}
              value={pwInput}
              onChange={e => { setPwInput(e.target.value); setPwError(false) }}
              onKeyDown={e => e.key === 'Enter' && unlock()}
              placeholder="Password"
              className={`bg-slate-900 border-slate-600 text-white pr-10 ${pwError ? 'border-red-500' : ''}`}
              autoFocus
            />
            <button onClick={() => setShowPw(p => !p)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200">
              {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
          {pwError && <p className="text-red-400 text-xs mb-3">Incorrect password</p>}
          <button onClick={unlock}
            className="w-full py-2.5 rounded-lg bg-amber-700 hover:bg-amber-600 text-white font-semibold text-sm transition-colors">
            Unlock
          </button>
        </div>
      </div>
    )
  }

  // ── Main private log screen ───────────────────────────────────────────────
  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="bg-amber-950 border border-amber-800 rounded-lg px-5 py-4 flex items-center justify-between">
        <div>
          <h1 className="text-amber-300 text-xl font-bold tracking-wide">Private Log — Actual Fuel Board</h1>
          <p className="text-amber-700 text-sm mt-0.5">HERNIT BRILLIANCE · CE calculation · Not included in official reports</p>
        </div>
        <Lock size={18} className="text-amber-700" />
      </div>

      {/* Controls */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div>
            <label className="text-xs text-slate-400">Date</label>
            <Input type="date" value={date} onChange={e => setDate(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" />
          </div>
          <div>
            <label className="text-xs text-slate-400">Fwd Draft (m)</label>
            <Input value={fwdDraft} onChange={e => setFwdDraft(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="5.20" />
          </div>
          <div>
            <label className="text-xs text-slate-400">Aft Draft (m)</label>
            <Input value={aftDraft} onChange={e => setAftDraft(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="6.80" />
          </div>
          <div>
            <label className="text-xs text-slate-400">Trim (calculated)</label>
            <div className="mt-1 h-10 flex items-center px-3 rounded-md bg-slate-900 border border-slate-700">
              <span className={`font-mono text-sm font-semibold ${trim !== 0 ? 'text-emerald-400' : 'text-slate-500'}`}>
                {trim !== 0 ? `${trim.toFixed(3)} m` : '—'}
              </span>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400">Notes</label>
            <Input value={notes} onChange={e => setNotes(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="Optional…" />
          </div>
        </div>
      </div>

      {/* CE Summary bar */}
      <div className="grid grid-cols-3 gap-3">
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center">
          <p className="text-xs text-slate-400">Official ROB (daily log)</p>
          <p className="text-lg font-bold font-mono text-slate-300">{officialTotalMt.toFixed(2)} MT</p>
        </div>
        <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center">
          <p className="text-xs text-slate-400">Private (actual) ROB</p>
          <p className="text-lg font-bold font-mono text-amber-400">{privateTotalMt.toFixed(2)} MT</p>
        </div>
        <div className={`rounded-lg p-3 text-center border ${
          extraMt > 0.01 ? 'bg-emerald-950 border-emerald-800' :
          extraMt < -0.01 ? 'bg-red-950 border-red-800' : 'bg-slate-800 border-slate-700'
        }`}>
          <p className="text-xs text-slate-400">Extra on Board (CE)</p>
          <p className={`text-lg font-bold font-mono ${
            extraMt > 0.01 ? 'text-emerald-400' : extraMt < -0.01 ? 'text-red-400' : 'text-slate-400'
          }`}>
            {extraMt > 0 ? '+' : ''}{extraMt.toFixed(2)} MT
          </p>
        </div>
      </div>

      {/* Tank grid */}
      <div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider">↑ FWD</span>
          <div className="flex-1 h-px bg-slate-700" />
        </div>
        <div className="grid gap-2 mb-1" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          {['Port', 'Center', 'Starboard'].map(l => (
            <div key={l} className="text-center text-[10px] text-slate-500 uppercase tracking-wider">{l}</div>
          ))}
        </div>
        <div className="gap-2" style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gridTemplateRows: 'repeat(4, auto)',
        }}>
          {DO_TANKS.map(t => {
            const [col, row] = DO_GRID[t.key] ?? [1, 1]
            const entry = draft[t.key]
            const privateMt = parseFloat(entry.mt) || 0
            const officialMt = officialRobs[t.key] ?? 0
            const delta = privateMt - officialMt
            const pct = Math.min(100, entry.pct_full)

            return (
              <div key={t.key} style={{ gridColumn: col, gridRow: row }}
                className="bg-slate-800 border border-slate-700 rounded-lg p-3">
                {/* Tank header */}
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-white text-[11px] font-semibold truncate">{t.tankName}</span>
                  <span className="text-[9px] text-slate-500 ml-1 shrink-0">{t.maxCapacity.toFixed(0)} m³</span>
                </div>

                {/* Fill bar */}
                <div className="w-full h-1.5 bg-slate-700 rounded-full mb-3">
                  <div className="h-full rounded-full bg-amber-500 transition-all duration-300"
                    style={{ width: `${pct}%` }} />
                </div>

                {/* Sounding input */}
                <div className="mb-1.5">
                  <label className="text-[9px] text-slate-400 uppercase tracking-wider">Sounding (m)</label>
                  <Input
                    value={entry.sounding}
                    onChange={e => handleSoundingChange(t.key, e.target.value)}
                    className="h-7 mt-0.5 text-xs bg-slate-900 border-slate-600 text-white font-mono"
                    placeholder="0.000"
                  />
                </div>

                {/* MT input */}
                <div className="mb-1.5">
                  <label className="text-[9px] text-slate-400 uppercase tracking-wider">Weight (MT)</label>
                  <Input
                    value={entry.mt}
                    onChange={e => handleMtChange(t.key, e.target.value)}
                    className="h-7 mt-0.5 text-xs bg-slate-900 border-slate-600 text-amber-300 font-mono font-semibold"
                    placeholder="0.000"
                  />
                </div>

                {/* Stats row */}
                <div className="flex justify-between text-[9px] text-slate-500 mb-1.5">
                  <span>Vol: {entry.volume_m3.toFixed(2)} m³</span>
                  <span>{entry.pct_full.toFixed(1)}%</span>
                </div>

                {/* Density */}
                <div className="mb-2">
                  <label className="text-[9px] text-slate-400 uppercase tracking-wider">Density</label>
                  <Input
                    value={entry.density}
                    onChange={e => handleDensityChange(t.key, e.target.value)}
                    className="h-6 mt-0.5 text-[10px] bg-slate-900 border-slate-700 text-slate-400 font-mono"
                  />
                </div>

                {/* CE delta */}
                {(privateMt > 0 || officialMt > 0) && (
                  <div className={`text-center text-[10px] font-mono font-semibold rounded px-1 py-0.5 ${
                    delta > 0.01 ? 'bg-emerald-950 text-emerald-400' :
                    delta < -0.01 ? 'bg-red-950 text-red-400' : 'text-slate-500'
                  }`}>
                    {delta > 0 ? '+' : ''}{delta.toFixed(2)} MT vs official
                  </div>
                )}
              </div>
            )
          })}
        </div>
        <div className="flex items-center gap-2 mt-2">
          <span className="text-[10px] text-slate-500 uppercase tracking-wider">↓ AFT</span>
          <div className="flex-1 h-px bg-slate-700" />
        </div>
      </div>

      {/* Save */}
      <button onClick={handleSave} disabled={saving}
        className={`w-full py-3 rounded-lg font-semibold text-sm flex items-center justify-center gap-2 transition-colors ${
          saved ? 'bg-emerald-700 text-white' : 'bg-amber-700 hover:bg-amber-600 text-white disabled:opacity-50'
        }`}>
        {saved ? <CheckCircle2 size={16} /> : <Save size={16} />}
        {saving ? 'Saving…' : saved ? 'Saved to private log' : `Save Private Log — ${date}`}
      </button>

      {/* CE Breakdown table */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-700">
          <h2 className="text-amber-400 text-sm font-semibold uppercase tracking-wide">CE Breakdown — Tank by Tank</h2>
        </div>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-slate-900 text-slate-400">
              <th className="text-left px-4 py-2">Tank</th>
              <th className="text-right px-4 py-2">Official MT</th>
              <th className="text-right px-4 py-2">Private MT</th>
              <th className="text-right px-4 py-2 text-amber-400">Extra MT</th>
            </tr>
          </thead>
          <tbody>
            {DO_TANKS.map(t => {
              const priv = parseFloat(draft[t.key].mt) || 0
              const off = officialRobs[t.key] ?? 0
              const delta = priv - off
              if (priv === 0 && off === 0) return null
              return (
                <tr key={t.key} className="border-t border-slate-700 hover:bg-slate-800/50">
                  <td className="px-4 py-2 text-slate-300">{t.tankName}</td>
                  <td className="px-4 py-2 text-right font-mono text-slate-400">{off.toFixed(3)}</td>
                  <td className="px-4 py-2 text-right font-mono text-amber-300">{priv.toFixed(3)}</td>
                  <td className={`px-4 py-2 text-right font-mono font-semibold ${
                    delta > 0.01 ? 'text-emerald-400' : delta < -0.01 ? 'text-red-400' : 'text-slate-500'
                  }`}>
                    {delta > 0 ? '+' : ''}{delta.toFixed(3)}
                  </td>
                </tr>
              )
            })}
            <tr className="border-t-2 border-amber-800 bg-amber-950/30">
              <td className="px-4 py-2 font-semibold text-amber-300">TOTAL</td>
              <td className="px-4 py-2 text-right font-mono font-semibold text-slate-300">{officialTotalMt.toFixed(3)}</td>
              <td className="px-4 py-2 text-right font-mono font-semibold text-amber-400">{privateTotalMt.toFixed(3)}</td>
              <td className={`px-4 py-2 text-right font-mono font-bold text-base ${
                extraMt > 0.01 ? 'text-emerald-400' : extraMt < -0.01 ? 'text-red-400' : 'text-slate-400'
              }`}>
                {extraMt > 0 ? '+' : ''}{extraMt.toFixed(3)} MT
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  )
}
