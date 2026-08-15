'use client'

import { useState, useEffect } from 'react'
import { format, subDays } from 'date-fns'
import { Input } from '@/components/ui/input'
import { getAllTanks } from '@/lib/sounding-data'
import { CheckCircle2 } from 'lucide-react'

function today() { return format(new Date(), 'yyyy-MM-dd') }
const ALL_TANKS = getAllTanks()

interface ConsumptionRow {
  tank_key: string
  tank_name: string
  category: string
  rob_start: number
  bunker_in: number
  bunker_out: number
  rob_end: number
  net_consumption: number
}

export default function ConsumptionPage() {
  // ── Record section ──────────────────────────────────────────────────────────
  const [recordDate, setRecordDate] = useState('')
  const [consumed, setConsumed] = useState<Record<string, string>>({})
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  function setConsumedQty(key: string, val: string) {
    setConsumed(prev => ({ ...prev, [key]: val }))
  }

  const totalConsumed = ALL_TANKS.reduce((s, t) => s + (parseFloat(consumed[t.key] ?? '') || 0), 0)

  async function applyConsumption() {
    const entries = ALL_TANKS
      .map(t => ({ tank_key: t.key, amount_mt: parseFloat(consumed[t.key] ?? '') || 0 }))
      .filter(e => e.amount_mt > 0)
    if (!entries.length) return

    setSaving(true)
    try {
      const res = await fetch('/api/consumption', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date: recordDate, entries }),
      })
      if (res.ok) {
        setSaved(true)
        setConsumed({})
        setTimeout(() => setSaved(false), 3000)
      }
    } finally {
      setSaving(false)
    }
  }

  // ── Report section ──────────────────────────────────────────────────────────
  const [from, setFrom] = useState('')
  const [to, setTo]     = useState('')

  // Dates are filled in after mount so server and client markup agree.
  useEffect(() => {
    setRecordDate(today())
    setFrom(format(subDays(new Date(), 7), 'yyyy-MM-dd'))
    setTo(today())
  }, [])
  const [selectedTanks, setSelectedTanks] = useState<string[]>([])
  const [rows, setRows]     = useState<ConsumptionRow[]>([])
  const [loading, setLoading] = useState(false)
  const [queried, setQueried] = useState(false)

  async function fetchConsumption() {
    setLoading(true)
    setQueried(true)
    try {
      const tanks = selectedTanks.length > 0 ? selectedTanks : ALL_TANKS.map(t => t.key)
      const res = await fetch(`/api/consumption?from=${from}&to=${to}&tanks=${tanks.join(',')}`)
      if (res.ok) setRows(await res.json())
    } finally {
      setLoading(false)
    }
  }

  function toggleTank(key: string) {
    setSelectedTanks(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]
    )
  }

  const totals = rows.reduce(
    (acc, r) => ({
      rob_start: acc.rob_start + r.rob_start,
      bunker_in: acc.bunker_in + r.bunker_in,
      bunker_out: acc.bunker_out + r.bunker_out,
      rob_end: acc.rob_end + r.rob_end,
      net_consumption: acc.net_consumption + r.net_consumption,
    }),
    { rob_start: 0, bunker_in: 0, bunker_out: 0, rob_end: 0, net_consumption: 0 }
  )

  const doRows = rows
  const doTotal = doRows.reduce((s, r) => s + r.net_consumption, 0)

  function fmt(v: number) { return v.toFixed(3) }

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-slate-800 border border-slate-700 rounded-lg px-5 py-4">
        <h1 className="text-white text-xl font-bold">Consumption Log</h1>
        <p className="text-slate-400 text-sm mt-0.5">Record daily fuel consumption — deducts automatically from tank soundings</p>
      </div>

      {/* ── Record Daily Consumption ── */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-slate-300 text-sm font-semibold uppercase tracking-wide">Record Daily Consumption</h2>
          <div className="flex items-center gap-3">
            <div>
              <label className="text-xs text-slate-400 mr-2">Date</label>
              <Input type="date" value={recordDate} onChange={e => setRecordDate(e.target.value)}
                className="bg-slate-700 border-slate-600 text-white h-8 text-xs w-36 inline-block" />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 mb-4">
          {ALL_TANKS.map(t => {
            const val = consumed[t.key] ?? ''
            const hasValue = parseFloat(val) > 0
            return (
              <div key={t.key}>
                <label className="text-[11px] text-slate-400 block mb-1">{t.tankName}</label>
                <div className="relative">
                  <Input
                    type="number"
                    min="0"
                    step="0.001"
                    value={val}
                    onChange={e => setConsumedQty(t.key, e.target.value)}
                    placeholder="0.000 MT"
                    className={`bg-slate-700 border-slate-600 text-white text-xs font-mono ${hasValue ? 'border-red-600 bg-red-950/30' : ''}`}
                  />
                </div>
              </div>
            )
          })}
        </div>

        <div className="flex items-center justify-between">
          <div className="text-sm text-slate-400">
            Total to deduct:{' '}
            <span className={`font-mono font-semibold ${totalConsumed > 0 ? 'text-red-400' : 'text-slate-500'}`}>
              {totalConsumed > 0 ? `-${totalConsumed.toFixed(3)} MT` : '—'}
            </span>
          </div>
          <button
            onClick={applyConsumption}
            disabled={saving || totalConsumed === 0}
            className={`flex items-center gap-2 px-6 py-2 rounded-lg font-semibold text-sm transition-colors disabled:opacity-40 ${
              saved ? 'bg-emerald-700 text-white' : 'bg-red-700 hover:bg-red-600 text-white'
            }`}
          >
            {saved && <CheckCircle2 size={15} />}
            {saving ? 'Applying…' : saved ? 'Applied to tanks' : 'Apply to Tank Soundings'}
          </button>
        </div>

        {saved && (
          <p className="text-xs text-emerald-400 mt-2">
            Consumption deducted from today&apos;s log. Refresh the Daily Sounding page to see updated values.
          </p>
        )}
      </div>

      {/* ── Consumption Report ── */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <h2 className="text-slate-300 text-sm font-semibold mb-3 uppercase tracking-wide">Consumption Report</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-4">
          <div>
            <label className="text-xs text-slate-400">From Date</label>
            <Input type="date" value={from} onChange={e => setFrom(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" />
          </div>
          <div>
            <label className="text-xs text-slate-400">To Date</label>
            <Input type="date" value={to} onChange={e => setTo(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" />
          </div>
        </div>

        <div className="mb-4">
          <label className="text-xs text-slate-400 block mb-2">Tank Filter (none = all)</label>
          <div className="flex flex-wrap gap-2">
            {ALL_TANKS.map(t => (
              <button key={t.key} onClick={() => toggleTank(t.key)}
                className={`px-2 py-1 rounded text-xs transition-colors ${
                  selectedTanks.includes(t.key)
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-700 text-slate-300 hover:bg-slate-600'
                }`}>
                {t.tankName}
              </button>
            ))}
          </div>
        </div>

        <button onClick={fetchConsumption} disabled={loading}
          className="px-6 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm disabled:opacity-50">
          {loading ? 'Calculating…' : 'Calculate Consumption'}
        </button>
      </div>

      {/* Results */}
      {queried && (
        <>
          {doRows.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center">
                <p className="text-xs text-slate-400">DO ROB Start</p>
                <p className="text-lg font-bold font-mono text-amber-400">
                  {fmt(doRows.reduce((s, r) => s + r.rob_start, 0))} MT
                </p>
              </div>
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center">
                <p className="text-xs text-slate-400">DO Net Consumption</p>
                <p className="text-lg font-bold font-mono text-red-400">{fmt(doTotal)} MT</p>
              </div>
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-3 text-center">
                <p className="text-xs text-slate-400">DO ROB End</p>
                <p className="text-lg font-bold font-mono text-amber-400">
                  {fmt(doRows.reduce((s, r) => s + r.rob_end, 0))} MT
                </p>
              </div>
            </div>
          )}

          <div className="rounded-lg border border-slate-700 overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="bg-slate-800 text-slate-400 text-xs">
                  <th className="text-left px-3 py-2">Tank</th>
                  <th className="text-right px-3 py-2">ROB Start (MT)</th>
                  <th className="text-right px-3 py-2 text-emerald-400">Bunker IN (MT)</th>
                  <th className="text-right px-3 py-2 text-red-400">Bunker OUT (MT)</th>
                  <th className="text-right px-3 py-2">ROB End (MT)</th>
                  <th className="text-right px-3 py-2 font-semibold text-white">Net Consumption</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center text-slate-500 py-8">
                      No data found for selected range
                    </td>
                  </tr>
                ) : (
                  <>
                    {rows.map(r => (
                      <tr key={r.tank_key} className="border-t border-slate-700 hover:bg-slate-800/50">
                        <td className="px-3 py-2 text-slate-200 text-xs">{r.tank_name}</td>
                        <td className="px-3 py-2 text-right font-mono text-xs text-slate-300">{fmt(r.rob_start)}</td>
                        <td className="px-3 py-2 text-right font-mono text-xs text-emerald-400">
                          {r.bunker_in > 0 ? `+${fmt(r.bunker_in)}` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-xs text-red-400">
                          {r.bunker_out > 0 ? `-${fmt(r.bunker_out)}` : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono text-xs text-slate-300">{fmt(r.rob_end)}</td>
                        <td className={`px-3 py-2 text-right font-mono text-xs font-semibold ${
                          r.net_consumption > 0 ? 'text-red-400' : r.net_consumption < 0 ? 'text-emerald-400' : 'text-slate-400'
                        }`}>
                          {r.net_consumption > 0 ? fmt(r.net_consumption) : r.net_consumption < 0 ? `(${fmt(Math.abs(r.net_consumption))})` : '—'}
                        </td>
                      </tr>
                    ))}
                    <tr className="border-t-2 border-slate-600 bg-slate-800">
                      <td className="px-3 py-2 text-xs font-semibold text-slate-300">TOTAL</td>
                      <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-slate-200">{fmt(totals.rob_start)}</td>
                      <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-emerald-400">
                        {totals.bunker_in > 0 ? `+${fmt(totals.bunker_in)}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-red-400">
                        {totals.bunker_out > 0 ? `-${fmt(totals.bunker_out)}` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-xs font-semibold text-slate-200">{fmt(totals.rob_end)}</td>
                      <td className={`px-3 py-2 text-right font-mono text-xs font-bold ${
                        totals.net_consumption > 0 ? 'text-red-400' : 'text-emerald-400'
                      }`}>{fmt(totals.net_consumption)}</td>
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  )
}
