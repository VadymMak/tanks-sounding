'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import Link from 'next/link'
import { format } from 'date-fns'
import TopBar from '@/components/TopBar'
import TankCard, { TankCardData } from '@/components/TankCard'
import { Input } from '@/components/ui/input'
import {
  getVolume, getSounding, getAllTanks, getCategories, defaultDensityFor, pctFull,
} from '@/lib/sounding-data'
import { VESSEL_NAME } from '@/lib/vessel'
import { ArrowRight, ArrowDownToLine, ArrowUpFromLine, CheckCircle2 } from 'lucide-react'

const TODAY = format(new Date(), 'yyyy-MM-dd')
const LS_KEY = `sounding-draft-${TODAY}`

const ALL_TANKS = getAllTanks()
const CATEGORIES = getCategories()

interface DraftState {
  port: string
  notes: string
  soundings: Record<string, { sounding: string; density: string }>
}

function initSoundings(): DraftState['soundings'] {
  const s: DraftState['soundings'] = {}
  for (const t of ALL_TANKS) {
    s[t.key] = { sounding: '', density: String(defaultDensityFor(t.key)) }
  }
  return s
}

export default function DailySoundingPage() {
  const [draft, setDraft] = useState<DraftState>({
    port: '', notes: '', soundings: initSoundings(),
  })
  const [mounted, setMounted] = useState(false)
  const [yesterdayRobs, setYesterdayRobs] = useState<Record<string, number>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  // Section B state
  const [pumpTank, setPumpTank] = useState('')
  const [pumpQty, setPumpQty] = useState('')
  const [pumpDone, setPumpDone] = useState('')

  useEffect(() => {
    setMounted(true)
    try {
      const raw = localStorage.getItem(LS_KEY)
      if (raw) {
        const parsed = JSON.parse(raw) as DraftState
        // Merge so a config change (new tank) can't leave a hole in the draft.
        setDraft({ ...parsed, soundings: { ...initSoundings(), ...parsed.soundings } })
      }
    } catch { /* corrupt draft — start clean */ }
  }, [])

  useEffect(() => {
    async function fetchYesterday() {
      const yesterday = format(new Date(Date.now() - 86400000), 'yyyy-MM-dd')
      try {
        const res = await fetch(`/api/daily-log?date=${yesterday}`)
        if (!res.ok) return
        const log = await res.json()
        if (!log?.soundings) return
        const robs: Record<string, number> = {}
        for (const s of log.soundings) robs[s.tank_key] = s.weight_mt
        setYesterdayRobs(robs)
      } catch { /* offline / no log — deltas simply won't show */ }
    }
    fetchYesterday()
  }, [])

  const saveDraft = useCallback((d: DraftState) => {
    try { localStorage.setItem(LS_KEY, JSON.stringify(d)) } catch { /* quota */ }
  }, [])

  function updateDraft(patch: Partial<DraftState>) {
    setDraft(prev => {
      const next = { ...prev, ...patch }
      saveDraft(next)
      return next
    })
  }

  const calcFor = useCallback((tankKey: string, entry?: { sounding: string; density: string }) => {
    const e = entry ?? draft.soundings[tankKey]
    const s = parseFloat(e?.sounding ?? '')
    const d = parseFloat(e?.density ?? '')
    if (!e || isNaN(s) || isNaN(d) || s < 0) {
      return { volume_m3: 0, weight_mt: 0, pct_full: 0, entered: false }
    }
    const vol = getVolume(tankKey, s)
    return { volume_m3: vol, weight_mt: vol * d, pct_full: pctFull(tankKey, vol), entered: true }
  }, [draft.soundings])

  function handleTankChange(tankKey: string, sounding: number, density: number) {
    setDraft(prev => {
      const next = {
        ...prev,
        soundings: {
          ...prev.soundings,
          [tankKey]: { sounding: String(sounding), density: String(density) },
        },
      }
      saveDraft(next)
      return next
    })
  }

  /** Deduct MT from a tank and back-calculate the resulting sounding. */
  function applyDeduction(tankKey: string, amountMt: number) {
    const entry = draft.soundings[tankKey]
    const d = parseFloat(entry?.density ?? '')
    const s = parseFloat(entry?.sounding ?? '')
    if (isNaN(s) || isNaN(d) || d <= 0) return
    const currentVol = getVolume(tankKey, s)
    const newWt = Math.max(0, currentVol * d - amountMt)
    const newSounding = getSounding(tankKey, newWt / d)
    setDraft(prev => {
      const next = {
        ...prev,
        soundings: {
          ...prev.soundings,
          [tankKey]: { sounding: newSounding.toFixed(3), density: String(d) },
        },
      }
      saveDraft(next)
      return next
    })
  }

  const cardData: TankCardData[] = useMemo(() => ALL_TANKS.map(t => {
    const entry = draft.soundings[t.key] ?? { sounding: '', density: String(defaultDensityFor(t.key)) }
    const calc = calcFor(t.key, entry)
    return {
      tankKey: t.key,
      tankName: t.tankName,
      category: t.category,
      maxCapacity: t.maxCapacity,
      maxSounding: t.maxSounding,
      sounding_m: parseFloat(entry.sounding) || 0,
      density: parseFloat(entry.density) || defaultDensityFor(t.key),
      volume_m3: calc.volume_m3,
      weight_mt: calc.weight_mt,
      pct_full: calc.pct_full,
      yesterdayRob: yesterdayRobs[t.key],
    }
  }), [draft.soundings, yesterdayRobs, calcFor])

  const byKey = useMemo(
    () => Object.fromEntries(cardData.map(c => [c.tankKey, c])),
    [cardData]
  )

  const categoryTotals = CATEGORIES.map(cat => ({
    category: cat,
    mt: cardData.filter(c => c.category === cat).reduce((s, c) => s + c.weight_mt, 0),
    m3: cardData.filter(c => c.category === cat).reduce((s, c) => s + c.volume_m3, 0),
  }))

  const enteredCount = ALL_TANKS.filter(t => calcFor(t.key).entered).length

  // ── Section B preview ───────────────────────────────────────────────────────
  const pumpPreview = (() => {
    if (!pumpTank) return null
    const qty = parseFloat(pumpQty)
    const card = byKey[pumpTank]
    if (!card || isNaN(qty) || qty <= 0) return null
    const density = card.density
    if (density <= 0) return null
    const newWt = Math.max(0, card.weight_mt - qty)
    const newVol = newWt / density
    const newSounding = getSounding(pumpTank, newVol)
    return {
      name: card.tankName,
      soundingBefore: card.sounding_m,
      soundingAfter: newSounding,
      robBefore: card.weight_mt,
      robAfter: newWt,
      short: qty > card.weight_mt + 1e-9,
      shortBy: qty - card.weight_mt,
    }
  })()

  function confirmPump() {
    if (!pumpPreview || pumpPreview.short) return
    applyDeduction(pumpTank, parseFloat(pumpQty))
    setPumpDone(`${parseFloat(pumpQty).toFixed(3)} MT deducted from ${pumpPreview.name}`)
    setPumpQty('')
    setTimeout(() => setPumpDone(''), 4000)
  }

  // ── Save ────────────────────────────────────────────────────────────────────
  async function handleSave() {
    setSaving(true)
    try {
      const soundings = ALL_TANKS
        .filter(t => calcFor(t.key).entered)
        .map(t => {
          const c = byKey[t.key]
          return {
            tank_key: t.key,
            sounding_m: c.sounding_m,
            density: c.density,
            volume_m3: c.volume_m3,
            weight_mt: c.weight_mt,
            pct_full: c.pct_full,
          }
        })
      const res = await fetch('/api/daily-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date: TODAY,
          fwd_draft: 0, aft_draft: 0, trim_avg: 0,
          port: draft.port, notes: draft.notes, soundings,
        }),
      })
      if (res.ok) {
        setSaved(true)
        setTimeout(() => setSaved(false), 3000)
      }
    } finally {
      setSaving(false)
    }
  }

  if (!mounted) return null

  return (
    <div className="flex flex-col gap-6">
      <TopBar port={draft.port} date={TODAY} onPortChange={p => updateDraft({ port: p })} />

      {/* ══ SECTION A ══════════════════════════════════════════════════════ */}
      <section data-section="A">
        <div className="flex items-baseline justify-between gap-3 mb-3">
          <h2 className="text-slate-200 text-sm font-semibold uppercase tracking-wide">
            <span className="text-blue-400">A</span> — Daily Sounding Update
          </h2>
          <span className="text-xs text-slate-500">
            {enteredCount} / {ALL_TANKS.length} tanks entered
          </span>
        </div>

        <div className="bg-slate-800 border border-slate-700 rounded-lg p-4 mb-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-400">Port / Position</label>
              <Input value={draft.port} onChange={e => updateDraft({ port: e.target.value })}
                className="bg-slate-700 border-slate-600 text-white mt-1" placeholder="e.g. Rotterdam anchorage" />
            </div>
            <div>
              <label className="text-xs text-slate-400">Notes</label>
              <Input value={draft.notes} onChange={e => updateDraft({ notes: e.target.value })}
                className="bg-slate-700 border-slate-600 text-white mt-1" placeholder="Optional…" />
            </div>
          </div>
        </div>

        {CATEGORIES.map(cat => {
          const cards = cardData.filter(c => c.category === cat)
          if (cards.length === 0) return null
          return (
            <div key={cat} className="mb-4">
              <div className="flex items-center gap-2 mb-2">
                <span className="text-[11px] text-slate-400 uppercase tracking-wider font-medium">{cat}</span>
                <div className="flex-1 h-px bg-slate-700" />
                <span className="text-[11px] text-slate-500 font-mono">
                  {cards.reduce((s, c) => s + c.weight_mt, 0).toFixed(2)} MT
                </span>
              </div>
              <div className="grid gap-3 grid-cols-2 md:grid-cols-3 xl:grid-cols-4">
                {cards.map(c => (
                  <TankCard key={c.tankKey} data={c} onChange={handleTankChange} onDeduct={applyDeduction} />
                ))}
              </div>
            </div>
          )
        })}

        <button onClick={handleSave} disabled={saving || enteredCount === 0}
          className={`w-full py-3 rounded-lg font-semibold text-sm transition-colors ${
            saved ? 'bg-emerald-700 text-white'
                  : 'bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 disabled:cursor-not-allowed'
          }`}>
          {saving ? 'Saving…'
            : saved ? '✓ Saved to database'
            : enteredCount === 0 ? 'Enter at least one sounding to save'
            : `Save Daily Log — ${TODAY}`}
        </button>
      </section>

      {/* ══ SECTION B ══════════════════════════════════════════════════════ */}
      <section data-section="B" className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <h2 className="text-slate-200 text-sm font-semibold uppercase tracking-wide mb-1">
          <span className="text-red-400">B</span> — Consumption / Pumping
        </h2>
        <p className="text-xs text-slate-500 mb-3">
          Enter the quantity consumed or pumped out. The new sounding is back-calculated from the
          tank table and written into Section A — save the daily log to persist it.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="text-xs text-slate-400">Tank</label>
            <select value={pumpTank} onChange={e => setPumpTank(e.target.value)}
              className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
              <option value="">— Select tank —</option>
              {ALL_TANKS.map(t => (
                <option key={t.key} value={t.key}>
                  {t.tankName} — ROB {byKey[t.key]?.weight_mt.toFixed(2) ?? '0.00'} MT
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400">Quantity consumed (MT)</label>
            <Input value={pumpQty} onChange={e => setPumpQty(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') confirmPump() }}
              className="mt-1 bg-slate-700 border-slate-600 text-white font-mono" placeholder="0.000" />
          </div>
          <div className="flex items-end">
            <button onClick={confirmPump} disabled={!pumpPreview || pumpPreview.short}
              className="w-full h-10 rounded-md font-semibold text-sm bg-red-700 hover:bg-red-600 text-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
              Apply deduction
            </button>
          </div>
        </div>

        {pumpTank && !byKey[pumpTank]?.sounding_m && (
          <p className="mt-3 text-xs text-amber-400">
            No sounding entered for this tank yet — enter today&apos;s sounding in Section A first,
            otherwise the deduction starts from zero.
          </p>
        )}

        {pumpPreview && (
          <div className={`mt-3 rounded-lg border p-3 ${
            pumpPreview.short ? 'bg-red-950/50 border-red-800' : 'bg-slate-900 border-slate-700'
          }`}>
            {pumpPreview.short ? (
              <p className="text-xs text-red-300">
                Insufficient stock — {pumpPreview.name} holds only {pumpPreview.robBefore.toFixed(3)} MT
                (short by {pumpPreview.shortBy.toFixed(3)} MT).
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Sounding (m)</p>
                  <div className="flex items-center gap-2 font-mono text-sm">
                    <span className="text-slate-400">{pumpPreview.soundingBefore.toFixed(3)}</span>
                    <ArrowRight size={12} className="text-slate-600" />
                    <span className="text-white font-semibold">{pumpPreview.soundingAfter.toFixed(3)}</span>
                  </div>
                </div>
                <div>
                  <p className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">ROB (MT)</p>
                  <div className="flex items-center gap-2 font-mono text-sm">
                    <span className="text-slate-400">{pumpPreview.robBefore.toFixed(2)}</span>
                    <ArrowRight size={12} className="text-slate-600" />
                    <span className="text-red-400 font-semibold">{pumpPreview.robAfter.toFixed(2)}</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {pumpDone && (
          <p className="mt-3 flex items-center gap-1.5 text-xs text-emerald-400">
            <CheckCircle2 size={13} /> {pumpDone}
          </p>
        )}
      </section>

      {/* ══ SECTION C ══════════════════════════════════════════════════════ */}
      <section data-section="C" className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <h2 className="text-slate-200 text-sm font-semibold uppercase tracking-wide mb-3">
          <span className="text-emerald-400">C</span> — Current ROB &amp; Bunker Operations
        </h2>

        <div className={`grid gap-3 mb-4 grid-cols-1 sm:grid-cols-${Math.min(CATEGORIES.length + 1, 4)}`}>
          {categoryTotals.map(t => (
            <div key={t.category} className="bg-slate-900 rounded-lg p-3 text-center">
              <p className="text-xs text-slate-400">{t.category} ROB</p>
              <p className="text-lg font-bold font-mono text-amber-400">{t.mt.toFixed(2)} MT</p>
              <p className="text-[11px] text-slate-500 font-mono">{t.m3.toFixed(2)} m³</p>
            </div>
          ))}
          <div className="bg-slate-900 rounded-lg p-3 text-center">
            <p className="text-xs text-slate-400">Total ROB</p>
            <p className="text-lg font-bold font-mono text-white">
              {categoryTotals.reduce((s, t) => s + t.mt, 0).toFixed(2)} MT
            </p>
            <p className="text-[11px] text-slate-500">{VESSEL_NAME}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Link href="/bunker-in"
            className="flex items-center justify-center gap-2 py-3 rounded-lg font-semibold text-sm bg-emerald-700 hover:bg-emerald-600 text-white transition-colors">
            <ArrowDownToLine size={16} /> Bunker IN — Receiving
          </Link>
          <Link href="/bunker-out"
            className="flex items-center justify-center gap-2 py-3 rounded-lg font-semibold text-sm bg-red-800 hover:bg-red-700 text-white transition-colors">
            <ArrowUpFromLine size={16} /> Bunker OUT — Delivering
          </Link>
        </div>
      </section>
    </div>
  )
}
