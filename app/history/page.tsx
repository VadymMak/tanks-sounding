'use client'

import { useState, useEffect, useRef } from 'react'
import { format, subDays } from 'date-fns'
import { Input } from '@/components/ui/input'
import { getAllTanks } from '@/lib/sounding-data'
import { Trash2, ChevronDown, ChevronRight } from 'lucide-react'

const ALL_TANKS = getAllTanks()
const FUEL_GRADES = ['VLSFO', 'MGO', 'HFO', 'LSMGO']

interface HistoryEvent {
  id: string
  type: 'daily' | 'bunker_in' | 'bunker_out' | 'consumption'
  date: string
  tank_key: string
  key_value: string
  details: Record<string, unknown>
  db_id: number
}

const TYPE_LABELS: Record<string, string> = {
  daily: 'Daily Sounding',
  bunker_in: 'Bunker IN',
  bunker_out: 'Bunker OUT',
  consumption: 'Consumption',
}

const TYPE_COLORS: Record<string, string> = {
  daily: 'bg-blue-900 text-blue-300',
  bunker_in: 'bg-emerald-900 text-emerald-300',
  bunker_out: 'bg-red-900 text-red-300',
  consumption: 'bg-purple-900 text-purple-300',
}

const GRADE_COLORS: Record<string, string> = {
  VLSFO: 'bg-amber-900 text-amber-300',
  HFO:   'bg-orange-900 text-orange-300',
  MGO:   'bg-blue-900 text-blue-300',
  LSMGO: 'bg-blue-900 text-blue-300',
}

// Group consecutive bunker_in / bunker_out events that share the same date value
// (all tanks from one submit share an identical date_commenced string)
interface EventGroup {
  kind: 'bunker_in' | 'bunker_out' | 'daily'
  date: string
  events: HistoryEvent[]
}
interface OtherRow {
  kind: 'other'
  event: HistoryEvent
}
type DisplayRow = EventGroup | OtherRow

function buildDisplayRows(events: HistoryEvent[]): DisplayRow[] {
  const rows: DisplayRow[] = []
  const groups: Record<string, EventGroup> = {}

  for (const e of events) {
    if (e.type === 'bunker_in' || e.type === 'bunker_out' || e.type === 'daily') {
      const key = `${e.type}::${e.date}`
      if (!groups[key]) {
        const g: EventGroup = { kind: e.type, date: e.date, events: [] }
        groups[key] = g
        rows.push(g)
      }
      groups[key].events.push(e)
    } else {
      rows.push({ kind: 'other', event: e })
    }
  }
  return rows
}

export default function HistoryPage() {
  const [from, setFrom] = useState('')
  const [to, setTo]     = useState('')
  const [type, setType] = useState('')
  const [tank, setTank] = useState('')
  const [fuelGrade, setFuelGrade] = useState('')
  const [events, setEvents]   = useState<HistoryEvent[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError]     = useState('')
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  // Use refs so the fetch function always reads current filter values
  const fromRef = useRef(from)
  const toRef   = useRef(to)
  const typeRef = useRef(type)
  const tankRef = useRef(tank)
  const gradeRef = useRef(fuelGrade)
  fromRef.current  = from
  toRef.current    = to
  typeRef.current  = type
  tankRef.current  = tank
  gradeRef.current = fuelGrade

  async function fetchHistory() {
    setLoading(true)
    setError('')
    try {
      const params = new URLSearchParams()
      if (fromRef.current)  params.set('from', fromRef.current)
      if (toRef.current)    params.set('to', toRef.current)
      if (typeRef.current)  params.set('type', typeRef.current)
      if (tankRef.current)  params.set('tank', tankRef.current)
      if (gradeRef.current) params.set('fuel_grade', gradeRef.current)
      const res = await fetch(`/api/history?${params}`)
      if (res.ok) {
        setEvents(await res.json())
      } else {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? `Server error ${res.status}`)
      }
    } catch (e) {
      setError(String(e))
    } finally {
      setLoading(false)
    }
  }

  // Filled after mount so server and client markup agree.
  useEffect(() => {
    setFrom(format(subDays(new Date(), 30), 'yyyy-MM-dd'))
    setTo(format(new Date(), 'yyyy-MM-dd'))
  }, [])

  useEffect(() => { fetchHistory() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function toggleGroup(key: string) {
    setExpanded(prev => ({ ...prev, [key]: !(prev[key] !== false) }))
  }

  async function deleteIds(apiPath: string, ids: number[]) {
    await Promise.all(ids.map(id => fetch(`${apiPath}/${id}`, { method: 'DELETE' })))
    await fetchHistory()
  }

  const displayRows = buildDisplayRows(events)

  return (
    <div className="flex flex-col gap-6">
      <div className="bg-slate-800 border border-slate-700 rounded-lg px-5 py-4">
        <h1 className="text-white text-xl font-bold">Full History Log</h1>
        <p className="text-slate-400 text-sm mt-0.5">All sounding, bunker, and consumption events</p>
      </div>

      {/* Filters */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg p-4">
        <h2 className="text-slate-300 text-sm font-semibold mb-3 uppercase tracking-wide">Filters</h2>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <div>
            <label className="text-xs text-slate-400">From</label>
            <Input type="date" value={from} onChange={e => setFrom(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" />
          </div>
          <div>
            <label className="text-xs text-slate-400">To</label>
            <Input type="date" value={to} onChange={e => setTo(e.target.value)}
              className="mt-1 bg-slate-700 border-slate-600 text-white" />
          </div>
          <div>
            <label className="text-xs text-slate-400">Event Type</label>
            <select value={type} onChange={e => setType(e.target.value)}
              className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
              <option value="">All Types</option>
              {Object.entries(TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400">Tank</label>
            <select value={tank} onChange={e => setTank(e.target.value)}
              className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
              <option value="">All Tanks</option>
              {ALL_TANKS.map(t => <option key={t.key} value={t.key}>{t.tankName}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-slate-400">Fuel Grade</label>
            <select value={fuelGrade} onChange={e => setFuelGrade(e.target.value)}
              className="mt-1 w-full h-10 bg-slate-700 border border-slate-600 text-white rounded-md px-3 text-sm">
              <option value="">All Grades</option>
              {FUEL_GRADES.map(g => <option key={g}>{g}</option>)}
            </select>
          </div>
        </div>
        <button onClick={fetchHistory} disabled={loading}
          className="mt-3 px-6 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-semibold text-sm disabled:opacity-50">
          {loading ? 'Loading…' : 'Apply Filters'}
        </button>
      </div>

      {error && (
        <div className="bg-red-950/40 border border-red-700 rounded-lg px-4 py-3 text-red-400 text-sm">
          {error}
        </div>
      )}

      {/* Events table */}
      <div className="rounded-lg border border-slate-700 overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="bg-slate-800 text-slate-400 text-xs">
              <th className="w-6 px-2 py-2" />
              <th className="text-left px-3 py-2">Type</th>
              <th className="text-left px-3 py-2">Date</th>
              <th className="text-left px-3 py-2">Details</th>
              <th className="text-right px-3 py-2">Total MT</th>
              <th className="w-10 px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {displayRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center text-slate-500 py-10">
                  {loading ? 'Loading…' : 'No events found'}
                </td>
              </tr>
            ) : displayRows.map((row, ri) => {
              if (row.kind === 'daily') {
                const g = row
                const first = g.events[0]
                const d = first.details
                const totalRob = g.events.reduce((s, e) => {
                  const rob = (e.details as Record<string, unknown>).rob
                  return s + (typeof rob === 'number' ? rob : 0)
                }, 0)
                const port = String(d.port ?? '—')
                const trim = typeof d.trim === 'number' ? d.trim.toFixed(2) : '—'
                const groupKey = `daily::${g.date}`
                const isOpen = expanded[groupKey] !== false

                return [
                  <tr key={`op-${groupKey}`}
                    className="border-t border-slate-700 hover:bg-slate-800/40 cursor-pointer"
                    onClick={() => toggleGroup(groupKey)}>
                    <td className="px-2 py-2 text-slate-500">
                      {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${TYPE_COLORS.daily}`}>
                        Daily Sounding
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-200 text-xs font-medium whitespace-nowrap">
                      {g.date?.slice(0, 10)}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-400">
                      Port: {port} · Trim: {trim} m
                      <span className="text-slate-600 ml-2">· {g.events.length} tank{g.events.length !== 1 ? 's' : ''}</span>
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-xs font-bold text-amber-400">
                      {totalRob.toFixed(2)} MT
                    </td>
                    <td />
                  </tr>,

                  ...(isOpen ? g.events.map(e => {
                    const rob = (e.details as Record<string, unknown>).rob
                    const robNum = typeof rob === 'number' ? rob : 0
                    const snd = (e.details as Record<string, unknown>).sounding
                    const sndNum = typeof snd === 'number' ? snd : 0
                    return (
                      <tr key={`tank-${e.id}`} className="bg-slate-900/60 border-t border-slate-800">
                        <td />
                        <td />
                        <td className="px-3 py-1.5 pl-8 text-slate-500 text-[11px]">↳ {e.tank_key}</td>
                        <td className="px-3 py-1.5 text-slate-600 text-[11px]">
                          {sndNum > 0 && <span>Sounding: {sndNum.toFixed(3)} m</span>}
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono text-[11px] text-amber-500">
                          {robNum.toFixed(3)} MT
                        </td>
                        <td />
                      </tr>
                    )
                  }) : []),
                ]
              }

              if (row.kind === 'bunker_in' || row.kind === 'bunker_out') {
                const g = row
                const first = g.events[0]
                const d = first.details
                const totalMt = g.events.reduce((s, e) => {
                  const qty = (e.details as Record<string, unknown>).quantity_mt
                  return s + (typeof qty === 'number' ? qty : 0)
                }, 0)
                const grade = String(d.fuel_grade ?? '')
                const party = g.kind === 'bunker_in'
                  ? String(d.supplier ?? '—')
                  : String(d.receiving_installation ?? '—')
                const bdn = g.kind === 'bunker_in'
                  ? String(d.bdn_number ?? '—')
                  : String(d.delivery_note ?? '—')
                const groupKey = `${g.kind}::${g.date}`
                const isOpen = expanded[groupKey] !== false
                const ids = g.events.map(e => e.db_id)
                const apiPath = g.kind === 'bunker_in' ? '/api/bunker-in' : '/api/bunker-out'

                return [
                  <tr key={`op-${groupKey}`}
                    className="border-t border-slate-700 hover:bg-slate-800/40 cursor-pointer"
                    onClick={() => toggleGroup(groupKey)}>
                    <td className="px-2 py-2 text-slate-500">
                      {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </td>
                    <td className="px-3 py-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${TYPE_COLORS[g.kind]}`}>
                        {TYPE_LABELS[g.kind]}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-slate-200 text-xs font-medium whitespace-nowrap">
                      {g.date?.slice(0, 16)}
                    </td>
                    <td className="px-3 py-2 text-xs text-slate-400">
                      <span className={`mr-2 px-1.5 py-0.5 rounded text-[10px] font-medium ${GRADE_COLORS[grade] ?? 'bg-slate-700 text-slate-300'}`}>
                        {grade}
                      </span>
                      {party}
                      {bdn !== '—' && <span className="text-slate-600 ml-2">BDN: {bdn}</span>}
                      <span className="text-slate-600 ml-2">· {g.events.length} tank{g.events.length !== 1 ? 's' : ''}</span>
                    </td>
                    <td className={`px-3 py-2 text-right font-mono text-xs font-bold ${g.kind === 'bunker_in' ? 'text-emerald-400' : 'text-red-400'}`}>
                      {g.kind === 'bunker_in' ? '+' : '-'}{totalMt.toFixed(2)} MT
                    </td>
                    <td className="px-3 py-2">
                      <button
                        onClick={ev => { ev.stopPropagation(); if (confirm(`Delete this ${TYPE_LABELS[g.kind]} operation (${g.events.length} records)?`)) deleteIds(apiPath, ids) }}
                        className="text-slate-600 hover:text-red-400 transition-colors">
                        <Trash2 size={14} />
                      </button>
                    </td>
                  </tr>,

                  ...(isOpen ? g.events.map(e => {
                    const qty = (e.details as Record<string, unknown>).quantity_mt
                    const qtyNum = typeof qty === 'number' ? qty : 0
                    const usgal = (e.details as Record<string, unknown>).quantity_usgal
                    const usgalNum = typeof usgal === 'number' ? usgal : 0
                    return (
                      <tr key={`tank-${e.id}`} className="bg-slate-900/60 border-t border-slate-800">
                        <td />
                        <td />
                        <td className="px-3 py-1.5 pl-8 text-slate-500 text-[11px]">↳ {e.tank_key}</td>
                        <td className="px-3 py-1.5 text-slate-500 text-[11px]">
                          {usgalNum > 0 && <span>{g.kind === 'bunker_in' ? '+' : '-'}{usgalNum.toFixed(0)} US Gal</span>}
                        </td>
                        <td className={`px-3 py-1.5 text-right font-mono text-[11px] ${g.kind === 'bunker_in' ? 'text-emerald-500' : 'text-red-500'}`}>
                          {g.kind === 'bunker_in' ? '+' : '-'}{qtyNum.toFixed(3)} MT
                        </td>
                        <td />
                      </tr>
                    )
                  }) : []),
                ]
              }

              // Remaining rows (consumption)
              const e = (row as OtherRow).event
              const detailText = e.type === 'consumption' ? e.tank_key : ''

              return (
                <tr key={`row-${ri}-${e.id}`} className="border-t border-slate-700 hover:bg-slate-800/50">
                  <td />
                  <td className="px-3 py-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${TYPE_COLORS[e.type] ?? 'bg-slate-700 text-slate-300'}`}>
                      {TYPE_LABELS[e.type] ?? e.type}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-slate-300 text-xs whitespace-nowrap">{e.date?.slice(0, 16)}</td>
                  <td className="px-3 py-2 text-slate-500 text-xs">{detailText}</td>
                  <td className={`px-3 py-2 text-right text-xs font-mono font-semibold ${
                    e.key_value?.startsWith('+') ? 'text-emerald-400' :
                    e.key_value?.startsWith('-') ? 'text-red-400' : 'text-slate-300'
                  }`}>{e.key_value}</td>
                  <td />
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {events.length > 0 && (
        <p className="text-slate-500 text-xs text-right">{events.length} records · {displayRows.length} operations/events</p>
      )}
    </div>
  )
}
