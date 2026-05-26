'use client'

import { useState, useEffect, useMemo } from 'react'
import { format } from 'date-fns'
import { Input } from '@/components/ui/input'
import DualResult from '@/components/DualResult'
import BunkerHistoryLog, { BunkerHistoryItem } from '@/components/BunkerHistoryLog'
import { getSounding, getAllTanks } from '@/lib/sounding-data'
import { AlertTriangle, ArrowRight, CheckCircle2, Shuffle, Info, RotateCcw } from 'lucide-react'

const TODAY_DT = format(new Date(), "yyyy-MM-dd'T'HH:mm")
const ALL_TANKS = getAllTanks()
const DO_TANK_ORDER = [
  '1 Port', '1 Stbd', '2 PORT', '2 STBD',
  '3 PORT', '3 CENTER', '3 STBD',
  'Overflow', 'SERVICE', 'SETTLING', 'DRAIN',
]
const DO_TANKS = ALL_TANKS
  .filter(t => t.category === 'Diesel Oil')
  .sort((a, b) => {
    const ai = DO_TANK_ORDER.indexOf(a.key)
    const bi = DO_TANK_ORDER.indexOf(b.key)
    return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi)
  })
const FUEL_GRADES = ['VLSFO', 'MGO', 'HFO', 'LSMGO']
const TRIM = 0

function mtToUsgal(mt: number, density: number) {
  if (!density || !mt) return 0
  return (mt * 1000 / density) * 0.264172
}

// Equal-distribution with per-tank cap.
// Each pass: divide remaining equally across uncapped tanks.
// If a tank's share >= its cap, fix it at cap and loop with remaining tanks.
// All uncapped tanks end up with exactly the same quantity.
function iterativeDistribute(
  keys: string[],
  total: number,
  getCap: (key: string) => number
): Record<string, number> {
  const result: Record<string, number> = {}
  const uncapped = new Set(keys)
  let remaining = total

  while (uncapped.size > 0) {
    const perTank = remaining / uncapped.size
    let anyCapped = false

    for (const key of Array.from(uncapped)) {
      const cap = getCap(key)
      if (perTank >= cap - 0.001) {
        result[key] = Math.max(0, cap)
        remaining -= Math.max(0, cap)
        uncapped.delete(key)
        anyCapped = true
      }
    }

    if (!anyCapped) {
      for (const key of Array.from(uncapped)) result[key] = Math.max(0, perTank)
      break
    }
  }
  return result
}

interface TankRob { weight_mt: number; sounding_m: number; volume_m3: number }
// manual: true = user typed this value; false = auto-filled by algorithm
interface Allocation { checked: boolean; qty: string; manual?: boolean }

export default function BunkerInPage() {
  const [form, setForm] = useState({
    supplier: '', barge_name: '', bdn_number: '', port_location: '',
    date_commenced: TODAY_DT, date_completed: TODAY_DT,
    surveyor: '', fuel_grade: 'VLSFO', density: '0.991', temp_c: '', viscosity: '',
    quantity_mt: '', remarks: '',
  })
  const [allocations, setAllocations] = useState<Record<string, Allocation>>(() =>
    Object.fromEntries(DO_TANKS.map(t => [t.key, { checked: false, qty: '', manual: false }]))
  )
  const [isManual, setIsManual] = useState(false)
  const [confirmDistribute, setConfirmDistribute] = useState(false)
  const [tankRobs, setTankRobs] = useState<Record<string, TankRob>>({})
  const [saving, setSaving] = useState(false)
  const [records, setRecords] = useState<BunkerHistoryItem[]>([])

  useEffect(() => { loadRecords(); fetchTankRobs() }, [])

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
      const res = await fetch('/api/bunker-in')
      if (res.ok) {
        const data = await res.json()
        setRecords(data.map((r: Record<string, unknown>) => ({
          id: r.id, date: String(r.date_commenced ?? ''), tank_key: String(r.tank_key ?? ''),
          quantity_mt: Number(r.quantity_mt), quantity_usgal: Number(r.quantity_usgal),
          fuel_grade: String(r.fuel_grade ?? ''), supplier: String(r.supplier ?? ''),
          bdn_number: String(r.bdn_number ?? ''),
        })))
      }
    } catch {}
  }

  function setField(key: string, val: string) { setForm(p => ({ ...p, [key]: val })) }

  // Derived constants available to all handlers
  const bdnQty     = parseFloat(form.quantity_mt) || 0
  const density    = parseFloat(form.density) || 0
  const totalUsGal = bdnQty > 0 && density > 0 ? mtToUsgal(bdnQty, density) : null

  // ── Core: equal-distribute BDN across given keys at 90% cap ─────────────────
  function runEqualDistribute(checkedKeys: string[]): Record<string, number> {
    if (checkedKeys.length === 0 || bdnQty <= 0 || density <= 0) return {}
    const cap90 = (key: string) => {
      const tank = DO_TANKS.find(t => t.key === key)!
      const vol = tankRobs[key]?.volume_m3 ?? 0
      return Math.max(0, tank.maxCapacity * 0.9 - vol) * density
    }
    return iterativeDistribute(checkedKeys, bdnQty, cap90)
  }

  // ── Helper: mutate `state` in-place — redistribute non-manual checked tanks
  // with the quantity remaining after summing all manual checked tanks.
  // Called after any manual edit or when checking a tank in manual mode.
  function applyManualRedistribution(state: Record<string, Allocation>) {
    const manualAllocated = DO_TANKS
      .filter(t => state[t.key].checked && state[t.key].manual)
      .reduce((sum, t) => sum + (parseFloat(state[t.key].qty) || 0), 0)
    const rem = Math.max(0, bdnQty - manualAllocated)

    const nonManualKeys = DO_TANKS
      .filter(t => state[t.key].checked && !state[t.key].manual)
      .map(t => t.key)

    if (nonManualKeys.length === 0 || density <= 0) return

    const cap90 = (key: string) => {
      const tank = DO_TANKS.find(t => t.key === key)!
      const vol = tankRobs[key]?.volume_m3 ?? 0
      return Math.max(0, tank.maxCapacity * 0.9 - vol) * density
    }
    const result = iterativeDistribute(nonManualKeys, rem, cap90)
    for (const key of nonManualKeys) {
      state[key] = { checked: true, qty: (result[key] ?? 0).toFixed(3), manual: false }
    }
  }

  // ── Checkbox toggle ──────────────────────────────────────────────────────────
  function handleCheck(tankKey: string, checked: boolean) {
    if (!checked) {
      setAllocations(prev => {
        const next = { ...prev, [tankKey]: { checked: false, qty: '', manual: false } }
        if (!isManual) {
          const stillChecked = DO_TANKS.filter(t => t.key !== tankKey && next[t.key].checked).map(t => t.key)
          if (stillChecked.length > 0 && bdnQty > 0 && density > 0) {
            const result = runEqualDistribute(stillChecked)
            for (const key of stillChecked) next[key] = { checked: true, qty: (result[key] ?? 0).toFixed(3), manual: false }
          }
        } else {
          applyManualRedistribution(next)
        }
        return next
      })
      return
    }

    if (!isManual) {
      // Non-manual: redistribute ALL checked tanks (including new) equally
      setAllocations(prev => {
        const next = { ...prev, [tankKey]: { checked: true, qty: '', manual: false } }
        const checkedKeys = DO_TANKS.filter(t => next[t.key].checked).map(t => t.key)
        if (checkedKeys.length > 0 && bdnQty > 0 && density > 0) {
          const result = runEqualDistribute(checkedKeys)
          for (const key of checkedKeys) next[key] = { checked: true, qty: (result[key] ?? 0).toFixed(3), manual: false }
        }
        return next
      })
      return
    }

    // Manual mode: add new tank as non-manual, then redistribute all non-manual tanks
    // with whatever BDN quantity remains after the user's manual entries.
    setAllocations(prev => {
      const next = { ...prev, [tankKey]: { checked: true, qty: '', manual: false } }
      applyManualRedistribution(next)
      return next
    })
  }

  // ── onChange: just update qty + mark as manual (no redistribution yet) ───────
  function setAllocQty(tankKey: string, qty: string) {
    setIsManual(true)
    setConfirmDistribute(false)
    setAllocations(prev => ({ ...prev, [tankKey]: { ...prev[tankKey], qty, manual: true } }))
  }

  // ── onBlur / Enter: fix the typed value, redistribute remainder equally
  //    across all other non-manual checked tanks. ────────────────────────────────
  function handleAllocBlur(tankKey: string) {
    setAllocations(prev => {
      const next = { ...prev, [tankKey]: { ...prev[tankKey], manual: true } }
      applyManualRedistribution(next)
      return next
    })
  }

  // ── Distribute equally ───────────────────────────────────────────────────────
  function distributeEqually() {
    const hasManual = DO_TANKS.some(t => allocations[t.key].manual)
    if (isManual && hasManual) { setConfirmDistribute(true); return }
    runDistribute()
  }

  function runDistribute() {
    const checkedKeys = DO_TANKS.filter(t => allocations[t.key].checked).map(t => t.key)
    if (checkedKeys.length < 1 || bdnQty <= 0 || density <= 0) return
    const result = runEqualDistribute(checkedKeys)
    setIsManual(false)
    setConfirmDistribute(false)
    setAllocations(prev => {
      const next = { ...prev }
      for (const key of checkedKeys) next[key] = { checked: true, qty: (result[key] ?? 0).toFixed(3), manual: false }
      return next
    })
  }

  // ── Quick-add: check tank + immediately re-distribute all checked equally ─────
  function quickAdd(tankKey: string) {
    setIsManual(false)
    setConfirmDistribute(false)
    setAllocations(prev => {
      const next = { ...prev, [tankKey]: { checked: true, qty: '', manual: false } }
      const checkedKeys = DO_TANKS.filter(t => next[t.key].checked).map(t => t.key)
      if (checkedKeys.length > 0 && bdnQty > 0 && density > 0) {
        const result = runEqualDistribute(checkedKeys)
        for (const key of checkedKeys) next[key] = { checked: true, qty: (result[key] ?? 0).toFixed(3), manual: false }
      }
      return next
    })
  }

  // ── Derived tank calculations ────────────────────────────────────────────────
  const tankCalcs = useMemo(() => {
    return DO_TANKS.map(tank => {
      const rob         = tankRobs[tank.key]
      const alloc       = allocations[tank.key]
      const robBefore   = rob?.weight_mt  ?? 0
      const volBefore   = rob?.volume_m3  ?? 0
      const soundBefore = rob?.sounding_m ?? 0

      const availableVolM3 = Math.max(0, tank.maxCapacity - volBefore)
      const availableMt    = availableVolM3 * density

      const allocQty   = alloc.checked ? (parseFloat(alloc.qty) || 0) : 0
      const allocVolM3 = density > 0 ? allocQty / density : 0

      const volAfter   = volBefore + allocVolM3
      const robAfter   = robBefore + allocQty
      const soundAfter = allocQty > 0 ? getSounding(tank.key, volAfter, TRIM) : soundBefore
      const pctAfter   = tank.maxCapacity > 0 ? (volAfter / tank.maxCapacity) * 100 : 0
      const exceeds    = volAfter > tank.maxCapacity + 0.0001
      const exceedsMt  = exceeds ? (volAfter - tank.maxCapacity) * density : 0
      const highFill   = !exceeds && pctAfter > 95   // amber: 95–100%
      const cappedAt90 = !exceeds && pctAfter >= 89 && pctAfter <= 91

      return {
        key: tank.key, name: tank.tankName, maxCapacity: tank.maxCapacity,
        robBefore, volBefore, soundBefore, availableVolM3, availableMt,
        allocQty, volAfter, robAfter, soundAfter, pctAfter,
        exceeds, exceedsMt, highFill, cappedAt90,
      }
    })
  }, [tankRobs, allocations, density])

  // ── Aggregate derived values ─────────────────────────────────────────────────
  const totalAllocated = tankCalcs.reduce((s, t) => s + t.allocQty, 0)
  const remaining      = bdnQty - totalAllocated
  const overAllocated  = totalAllocated > bdnQty + 0.005
  const underAllocated = bdnQty > 0 && remaining > 0.005
  const anyExceeds     = tankCalcs.some(t => t.exceeds && allocations[t.key].checked)
  const checkedCount   = DO_TANKS.filter(t => allocations[t.key].checked).length
  const fullyAllocated = bdnQty > 0 && !overAllocated && !underAllocated
  const hasManual      = DO_TANKS.some(t => allocations[t.key].manual)

  // Tanks auto-set to 0 because BDN was already fully covered by manual entries
  const zeroAutoFilled = tankCalcs.filter(t =>
    allocations[t.key].checked && allocations[t.key].qty === '0' && !allocations[t.key].manual
  )

  // Suggestion strip: tanks at 90% cap + unchecked tanks with room
  const cappedTanks    = tankCalcs.filter(t => allocations[t.key].checked && t.cappedAt90)
  const suggestedTanks = tankCalcs.filter(t => !allocations[t.key].checked && t.availableMt > 5).slice(0, 4)
  const showSuggestion = !isManual && cappedTanks.length > 0 && suggestedTanks.length > 0 && bdnQty > 0

  const canConfirm = bdnQty > 0 && density > 0 && checkedCount > 0 && fullyAllocated && !anyExceeds

  // ── Submit ───────────────────────────────────────────────────────────────────
  async function handleSubmit() {
    if (!canConfirm) return
    setSaving(true)
    try {
      const checkedTanks = tankCalcs.filter(t => allocations[t.key].checked && t.allocQty > 0)
      await Promise.all(checkedTanks.map(t =>
        fetch('/api/bunker-in', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...form,
            density,
            temp_c:            parseFloat(form.temp_c)    || null,
            viscosity:         parseFloat(form.viscosity) || null,
            tank_key:          t.key,
            quantity_mt:       t.allocQty,
            quantity_usgal:    mtToUsgal(t.allocQty, density),
            sounding_before_m: t.soundBefore,
            sounding_after_m:  t.soundAfter,
            rob_before_mt:     t.robBefore,
            rob_after_mt:      t.robAfter,
          }),
        })
      ))
      await loadRecords()
      await fetchTankRobs()
      setAllocations(Object.fromEntries(DO_TANKS.map(t => [t.key, { checked: false, qty: '', manual: false }])))
      setIsManual(false)
      setConfirmDistribute(false)
      setField('quantity_mt', '')
    } finally {
      setSaving(false)
    }
  }

  async function handleDelete(ids: number[]) {
    await Promise.all(ids.map(id => fetch(`/api/bunker-in/${id}`, { method: 'DELETE' })))
    await loadRecords()
    await fetchTankRobs()
  }

  // ── Display helpers ──────────────────────────────────────────────────────────
  const allocPct          = bdnQty > 0 ? Math.min(100, (totalAllocated / bdnQty) * 100) : 0
  const barColour         = overAllocated ? 'bg-red-500' : fullyAllocated ? 'bg-emerald-500' : 'bg-amber-500'
  const checkedForPreview = tankCalcs.filter(t => allocations[t.key].checked && t.allocQty > 0)

  const confirmLabel = saving
    ? 'Saving…'
    : anyExceeds
    ? 'Fix tank capacity errors first'
    : overAllocated
    ? 'Fix over-allocation first'
    : underAllocated
    ? `Allocate remaining ${remaining.toFixed(2)} MT first`
    : checkedCount === 0 || !bdnQty
    ? 'Select tanks and enter BDN quantity'
    : `Confirm Bunker IN — ${checkedCount} tank${checkedCount > 1 ? 's' : ''}, ${totalAllocated.toFixed(2)} MT`

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="bg-emerald-950 border border-emerald-800 rounded-lg px-5 py-4">
        <h1 className="text-emerald-300 text-xl font-bold tracking-wide">Bunker IN — Receiving</h1>
        <p className="text-emerald-600 text-sm mt-0.5">HERNIT BRILLIANCE · Record fuel received on board</p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 flex flex-col gap-4">

          {/* Supply details */}
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <h3 className="text-sm text-emerald-400 font-semibold mb-3 uppercase tracking-wide">Supply Details</h3>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-slate-400">Supplier Name</label>
                <Input value={form.supplier} onChange={e => setField('supplier', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Barge / Terminal Name</label>
                <Input value={form.barge_name} onChange={e => setField('barge_name', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">BDN Number</label>
                <Input value={form.bdn_number} onChange={e => setField('bdn_number', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Port / Anchorage</label>
                <Input value={form.port_location} onChange={e => setField('port_location', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Date &amp; Time Commenced</label>
                <Input type="datetime-local" value={form.date_commenced}
                  onChange={e => setField('date_commenced', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Date &amp; Time Completed</label>
                <Input type="datetime-local" value={form.date_completed}
                  onChange={e => setField('date_completed', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Surveyor / Witness</label>
                <Input value={form.surveyor} onChange={e => setField('surveyor', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Remarks</label>
                <Input value={form.remarks} onChange={e => setField('remarks', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="Optional" />
              </div>
            </div>
          </div>

          {/* Fuel details */}
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <h3 className="text-sm text-emerald-400 font-semibold mb-3 uppercase tracking-wide">Fuel Details</h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs text-slate-400">Fuel Grade</label>
                <select value={form.fuel_grade} onChange={e => setField('fuel_grade', e.target.value)}
                  className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
                  {FUEL_GRADES.map(g => <option key={g}>{g}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400">BDN Quantity (MT)</label>
                <Input value={form.quantity_mt} onChange={e => setField('quantity_mt', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="0.000" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Density (t/m³)</label>
                <Input value={form.density} onChange={e => setField('density', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Temp °C</label>
                <Input value={form.temp_c} onChange={e => setField('temp_c', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="Optional" />
              </div>
              <div>
                <label className="text-xs text-slate-400">Viscosity (cSt)</label>
                <Input value={form.viscosity} onChange={e => setField('viscosity', e.target.value)}
                  className="mt-1 bg-slate-700 border-slate-600 text-white" placeholder="Optional" />
              </div>
            </div>
            <div className="mt-4">
              <DualResult mt={bdnQty || null} usGal={totalUsGal} label="BDN Total" />
            </div>
          </div>

          {/* ── Multi-tank allocation table ── */}
          <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">

            {/* Section header + Distribute equally button */}
            <div className="flex items-start justify-between gap-3 mb-1">
              <div>
                <h3 className="text-sm text-emerald-400 font-semibold uppercase tracking-wide">
                  Tank Allocation — Receiving Tanks
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tick tanks to distribute BDN quantity equally. Type a quantity and press Enter to fix it — the rest redistribute automatically.
                </p>
              </div>
              {checkedCount >= 2 && !confirmDistribute && (
                <button
                  onClick={distributeEqually}
                  disabled={bdnQty <= 0 || density <= 0}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-slate-700 hover:bg-slate-600 text-emerald-300 border border-slate-600 disabled:opacity-40 transition-colors shrink-0"
                >
                  <Shuffle size={12} />
                  Distribute equally
                </button>
              )}
            </div>

            {/* Confirmation strip for Distribute equally */}
            {confirmDistribute && (
              <div className="mb-3 flex items-center justify-between gap-3 bg-slate-700/60 border border-slate-600 rounded px-3 py-2 text-xs">
                <span className="text-slate-300">
                  This will reset all quantities and redistribute{' '}
                  <span className="text-white font-semibold">{bdnQty.toFixed(2)} MT</span> equally across{' '}
                  <span className="text-white font-semibold">{checkedCount} tank{checkedCount !== 1 ? 's' : ''}</span>.
                  Continue?
                </span>
                <div className="flex gap-2 shrink-0">
                  <button onClick={runDistribute}
                    className="px-3 py-1 rounded text-xs font-semibold bg-emerald-700 hover:bg-emerald-600 text-white transition-colors">
                    Yes
                  </button>
                  <button onClick={() => setConfirmDistribute(false)}
                    className="px-3 py-1 rounded text-xs font-semibold bg-slate-600 hover:bg-slate-500 text-slate-200 transition-colors">
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {/* Allocation table */}
            <div className="rounded-md border border-slate-700 overflow-x-auto">
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="bg-slate-900 text-slate-400 text-xs">
                    <th className="w-8 px-2 py-2" />
                    <th className="text-left px-3 py-2">Tank</th>
                    <th className="text-right px-3 py-2">ROB (MT)</th>
                    <th className="text-right px-3 py-2">Space (MT)</th>
                    <th className="text-right px-3 py-2 w-32">Allocate (MT)</th>
                    <th className="text-right px-3 py-2">% After</th>
                    <th className="px-2 py-2 w-8" />
                  </tr>
                </thead>
                <tbody>
                  {tankCalcs.map(t => {
                    const alloc    = allocations[t.key]
                    const isActive = alloc.checked
                    const isZero   = isActive && alloc.qty === '0' && !alloc.manual
                    const rowBg    = isActive
                      ? isZero        ? 'bg-amber-950/20'
                      : t.exceeds     ? 'bg-red-950/40'
                      : t.highFill    ? 'bg-amber-950/30'
                      : 'bg-emerald-950/20'
                      : ''

                    return (
                      <tr key={t.key} className={`border-t border-slate-700 transition-colors ${rowBg}`}>
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={alloc.checked}
                            onChange={e => handleCheck(t.key, e.target.checked)}
                            className="w-4 h-4 accent-emerald-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-3 py-2 text-slate-200 text-xs font-medium">{t.name}</td>
                        <td className="px-3 py-2 text-right font-mono text-xs text-slate-300">
                          {t.robBefore.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-xs text-slate-400">
                          {density > 0 ? t.availableMt.toFixed(2) : '—'}
                        </td>
                        <td className="px-2 py-1.5 w-32">
                          <Input
                            value={alloc.qty}
                            disabled={!isActive}
                            onChange={e => setAllocQty(t.key, e.target.value)}
                            onBlur={() => { if (isActive) handleAllocBlur(t.key) }}
                            onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur() }}
                            className="h-7 text-xs text-right bg-slate-900 border-slate-600 text-white disabled:opacity-30 disabled:cursor-not-allowed font-mono"
                            placeholder={isActive ? '0.000' : '—'}
                          />
                        </td>
                        <td className={`px-3 py-2 text-right font-mono text-xs font-semibold ${
                          isActive && t.exceeds      ? 'text-red-400'     :
                          isActive && t.highFill     ? 'text-amber-400'   :
                          isActive && t.allocQty > 0 ? 'text-emerald-400' :
                          'text-slate-500'
                        }`}>
                          {isActive && t.allocQty > 0 ? `${t.pctAfter.toFixed(1)}%` : '—'}
                        </td>
                        <td className="px-2 py-2 text-center">
                          {isActive && t.exceeds && (
                            <AlertTriangle size={14} className="text-red-400 mx-auto" />
                          )}
                          {isActive && !t.exceeds && t.highFill && (
                            <AlertTriangle size={14} className="text-amber-400 mx-auto" />
                          )}
                          {isActive && !t.exceeds && !t.highFill && t.allocQty > 0 && (
                            <CheckCircle2 size={14} className="text-emerald-500 mx-auto" />
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Already-fully-allocated notice */}
            {zeroAutoFilled.length > 0 && (
              <div className="mt-2 flex items-center gap-2 bg-amber-950/50 border border-amber-800/60 rounded px-3 py-2 text-xs text-amber-300">
                <Info size={12} className="shrink-0" />
                Already fully allocated —{' '}
                <span className="font-medium">{zeroAutoFilled.map(t => t.name).join(', ')}</span>
                {zeroAutoFilled.length === 1 ? ' has' : ' have'} been set to 0.
                Adjust other tanks first if you want to use {zeroAutoFilled.length === 1 ? 'it' : 'them'}.
              </div>
            )}

            {/* Suggestion strip — tanks at 90% cap with unchecked tanks having room */}
            {showSuggestion && (
              <div className="mt-2 bg-slate-700/40 border border-slate-600 rounded px-3 py-2.5">
                <p className="text-xs text-slate-300 mb-2">
                  <span className="text-emerald-300 font-medium">
                    {cappedTanks.map(t => t.name).join(' & ')}
                  </span>
                  {cappedTanks.length === 1 ? ' is' : ' are'} at 90% — add more tanks to distribute more evenly:
                </p>
                <div className="flex flex-wrap gap-2">
                  {suggestedTanks.map(t => (
                    <button key={t.key} onClick={() => quickAdd(t.key)}
                      className="px-2.5 py-1 rounded text-xs font-semibold bg-emerald-900/50 hover:bg-emerald-800/60 text-emerald-300 border border-emerald-700/50 transition-colors">
                      + {t.name} ({t.availableMt.toFixed(0)} MT free)
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Manual-mode under-allocated notice */}
            {isManual && underAllocated && zeroAutoFilled.length === 0 && (
              <div className="mt-2 flex items-center gap-2 bg-slate-700/40 border border-slate-600 rounded px-3 py-2 text-xs text-slate-400">
                <Info size={12} className="shrink-0" />
                Still <span className="text-amber-300 font-semibold mx-1">{remaining.toFixed(2)} MT</span> unallocated —
                add another tank or edit existing quantities.
              </div>
            )}

            {/* ── Running total bar ── */}
            <div className="mt-3 space-y-1.5">
              <div className="w-full h-2 bg-slate-700 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-300 ${barColour}`}
                  style={{ width: `${allocPct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <span className={`font-semibold ${
                    overAllocated  ? 'text-red-400'     :
                    fullyAllocated ? 'text-emerald-400' :
                    'text-slate-300'
                  }`}>
                    {overAllocated
                      ? `Over-allocated by ${Math.abs(remaining).toFixed(2)} MT`
                      : `Allocated: ${totalAllocated.toFixed(2)} MT / ${bdnQty.toFixed(2)} MT`}
                  </span>
                  {isManual && (
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-amber-900/60 text-amber-300 border border-amber-700/60">
                      Manual
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {isManual && checkedCount > 0 && (
                    <button
                      onClick={runDistribute}
                      disabled={bdnQty <= 0 || density <= 0}
                      className="flex items-center gap-1 text-xs text-amber-400 hover:text-amber-300 disabled:opacity-40 transition-colors"
                    >
                      <RotateCcw size={11} />
                      Reset to auto-distribute
                    </button>
                  )}
                  {!overAllocated && !fullyAllocated && bdnQty > 0 && !isManual && (
                    <span className="font-mono text-amber-400">
                      {remaining.toFixed(2)} MT remaining
                    </span>
                  )}
                  {fullyAllocated && (
                    <span className="flex items-center gap-1 text-emerald-400 font-semibold">
                      <CheckCircle2 size={12} /> Fully allocated
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* ── Per-tank warning banners ── */}
            {tankCalcs.some(t => allocations[t.key].checked && (t.exceeds || t.highFill)) && (
              <div className="mt-2 space-y-1">
                {tankCalcs
                  .filter(t => allocations[t.key].checked && (t.exceeds || t.highFill))
                  .map(t => (
                    <div key={t.key} className={`flex items-center gap-2 px-3 py-1.5 rounded text-xs ${
                      t.exceeds
                        ? 'bg-red-950 border border-red-800 text-red-300'
                        : 'bg-amber-950 border border-amber-800 text-amber-300'
                    }`}>
                      <AlertTriangle size={12} className="shrink-0" />
                      {t.exceeds
                        ? `${t.name}: Exceeds tank capacity by ${t.exceedsMt.toFixed(2)} MT`
                        : `${t.name}: Will be ${t.pctAfter.toFixed(1)}% full after receiving`}
                    </div>
                  ))}
              </div>
            )}

            {/* ── Tank update preview table ── */}
            {checkedForPreview.length > 0 && (
              <div className="mt-4">
                <p className="text-xs text-slate-400 font-medium uppercase tracking-wide mb-2">
                  Tank Update Preview
                </p>
                <div className="rounded-md border border-slate-700 overflow-x-auto">
                  <table className="w-full text-xs min-w-[480px]">
                    <thead>
                      <tr className="bg-slate-900 text-slate-500">
                        <th className="text-left px-3 py-1.5">Tank</th>
                        <th className="text-right px-3 py-1.5">Sounding (m)</th>
                        <th className="text-right px-3 py-1.5">ROB (MT)</th>
                        <th className="text-right px-3 py-1.5">Qty (MT)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {checkedForPreview.map(t => (
                        <tr key={t.key} className="border-t border-slate-700">
                          <td className="px-3 py-1.5 text-slate-300 font-medium">{t.name}</td>
                          <td className="px-3 py-1.5 text-right font-mono text-slate-400">
                            <span>{t.soundBefore.toFixed(3)}</span>
                            <ArrowRight size={10} className="inline mx-1 text-slate-600" />
                            <span className="text-white">{t.soundAfter.toFixed(3)}</span>
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-slate-400">
                            <span>{t.robBefore.toFixed(2)}</span>
                            <ArrowRight size={10} className="inline mx-1 text-slate-600" />
                            <span className="text-emerald-400">{t.robAfter.toFixed(2)}</span>
                          </td>
                          <td className="px-3 py-1.5 text-right font-mono text-emerald-400 font-semibold">
                            +{t.allocQty.toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* ── Confirm button ── */}
          <button
            onClick={handleSubmit}
            disabled={saving || !canConfirm}
            className={`w-full py-3 rounded-lg font-semibold text-sm transition-colors ${
              canConfirm
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-slate-700 text-slate-400 cursor-not-allowed opacity-60'
            }`}
          >
            {confirmLabel}
          </button>
        </div>

        {/* ── Report preview panel ── */}
        <div className="bg-slate-900 border border-slate-700 rounded-lg p-4 h-fit sticky top-4">
          <h3 className="text-sm text-slate-400 font-semibold mb-3 uppercase tracking-wide">Report Preview</h3>
          <div className="flex flex-col gap-1.5 text-xs">
            {[
              ['Vessel',           'HERNIT BRILLIANCE'],
              ['Date Commenced',   form.date_commenced],
              ['Date Completed',   form.date_completed],
              ['Supplier',         form.supplier      || '—'],
              ['Barge',            form.barge_name    || '—'],
              ['BDN No.',          form.bdn_number    || '—'],
              ['Port',             form.port_location || '—'],
              ['Fuel Grade',       form.fuel_grade],
              ['BDN Qty (MT)',     bdnQty > 0 ? bdnQty.toFixed(3) : '—'],
              ['BDN Qty (US Gal)', totalUsGal ? totalUsGal.toFixed(0) : '—'],
              ['Density',          form.density],
              ['Temp °C',          form.temp_c    || '—'],
              ['Viscosity',        form.viscosity || '—'],
              ['Surveyor',         form.surveyor  || '—'],
              ['Remarks',          form.remarks   || '—'],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-slate-800 pb-1">
                <span className="text-slate-500 shrink-0">{k}</span>
                <span className="text-slate-200 text-right">{v}</span>
              </div>
            ))}
            {checkedForPreview.length > 0 && (
              <div className="mt-2 pt-2 border-t border-slate-700">
                <p className="text-slate-500 mb-1.5">Tank split ({checkedForPreview.length}):</p>
                {checkedForPreview.map(t => (
                  <div key={t.key} className="flex justify-between gap-2 border-b border-slate-800 pb-1">
                    <span className="text-slate-400">{t.name}</span>
                    <span className="text-emerald-400 font-mono">+{t.allocQty.toFixed(2)} MT</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* History */}
      <div>
        <h2 className="text-slate-300 text-sm font-semibold mb-3 uppercase tracking-wide">Bunker IN History</h2>
        <BunkerHistoryLog items={records} type="in" onDelete={handleDelete} />
      </div>
    </div>
  )
}
