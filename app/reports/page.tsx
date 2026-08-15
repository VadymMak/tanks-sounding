'use client'

import { useState, useEffect, useCallback, Fragment } from 'react'
import { format, subDays } from 'date-fns'
import { Printer, Download } from 'lucide-react'
import { VESSEL_NAME, mtToUsGal } from '@/lib/vessel'
import { getAllTanks, getCategories, TANK_ORDER } from '@/lib/sounding-data'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import {
  Table, TableHeader, TableBody, TableFooter,
  TableRow, TableHead, TableCell,
} from '@/components/ui/table'

// ── Local types (no import of better-sqlite3-backed lib/db on the client) ──

interface TankSoundingRow {
  tank_key: string
  sounding_m: number
  density: number
  volume_m3: number
  weight_mt: number
  pct_full: number
}

interface DailyLogData {
  id: number
  date: string
  port: string
  notes: string
  soundings: TankSoundingRow[]
}

interface BunkerInRow {
  id: number
  date_commenced: string
  date_completed: string
  supplier: string
  barge_name: string
  bdn_number: string
  port_location: string
  fuel_grade: string
  density: number
  temp_c: number
  viscosity: number
  quantity_mt: number
  quantity_usgal: number
  tank_key: string
  sounding_before_m: number
  sounding_after_m: number
  rob_before_mt: number
  rob_after_mt: number
  surveyor: string
  remarks: string
}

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

// ── Helpers ─────────────────────────────────────────────────────────────────

function fmt2(n: number | null | undefined): string {
  if (n == null || !isFinite(n as number)) return '—'
  return (n as number).toFixed(2)
}

function fmtPct(n: number | null | undefined): string {
  if (n == null || !isFinite(n as number)) return '—'
  return (n as number).toFixed(1) + ' %'
}

function usGalDisplay(qty_mt: number, qty_usgal: number | null, density: number | null): string {
  const val = qty_usgal || (qty_mt && density ? mtToUsGal(qty_mt, density) : 0)
  return val ? Math.round(val).toLocaleString() : '—'
}

function groupBunkerOps(rows: BunkerInRow[]): BunkerInRow[][] {
  const map = new Map<string, BunkerInRow[]>()
  for (const r of rows) {
    const key = `${r.bdn_number ?? ''}||${r.date_commenced ?? ''}`
    if (!map.has(key)) map.set(key, [])
    map.get(key)!.push(r)
  }
  return Array.from(map.values())
}

const TANK_ORDER_IDX = new Map(TANK_ORDER.map((k, i) => [k, i]))

function sortByTankOrder(rows: BunkerInRow[]): BunkerInRow[] {
  return [...rows].sort(
    (a, b) => (TANK_ORDER_IDX.get(a.tank_key) ?? 999) - (TANK_ORDER_IDX.get(b.tank_key) ?? 999),
  )
}

function exportJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

// ── Static data (module-scope is safe — no Date calls here) ─────────────────

const ALL_TANKS = getAllTanks()
const CATEGORIES = getCategories()
const TANK_NAME_MAP = new Map(ALL_TANKS.map(t => [t.key, t.tankName]))

// ── Component ────────────────────────────────────────────────────────────────

export default function ReportsPage() {
  // All date state starts as '' — populated in useEffect to avoid hydration
  // mismatch (gotcha §5.1 in AGENT_BRIEF).
  const [robDate, setRobDate] = useState('')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [generatedAt, setGeneratedAt] = useState('')

  useEffect(() => {
    const td = format(new Date(), 'yyyy-MM-dd')
    const fd = format(subDays(new Date(), 30), 'yyyy-MM-dd')
    setRobDate(td)
    setFromDate(fd)
    setToDate(td)
    setGeneratedAt(new Date().toLocaleString())
  }, [])

  // ── Tab 1: Daily ROB ───────────────────────────────────────────────────────

  const [robData, setRobData] = useState<DailyLogData | null>(null)
  const [robLoading, setRobLoading] = useState(false)
  const [robError, setRobError] = useState('')
  const [robFetched, setRobFetched] = useState(false)

  const fetchRob = useCallback(async (date: string) => {
    if (!date) return
    setRobLoading(true)
    setRobError('')
    try {
      const r = await fetch(`/api/daily-log?date=${date}`)
      if (!r.ok) throw new Error(await r.text())
      setRobData(await r.json())
    } catch (e) {
      setRobError(String(e))
    } finally {
      setRobLoading(false)
      setRobFetched(true)
    }
  }, [])

  useEffect(() => {
    if (robDate) fetchRob(robDate)
  }, [robDate, fetchRob])

  // ── Tab 2: Bunker IN (fetch all, filter client-side) ───────────────────────

  const [bunkerAll, setBunkerAll] = useState<BunkerInRow[]>([])
  const [bunkerLoading, setBunkerLoading] = useState(false)
  const [bunkerError, setBunkerError] = useState('')

  useEffect(() => {
    setBunkerLoading(true)
    fetch('/api/bunker-in')
      .then(r => r.json())
      .then(data => setBunkerAll(Array.isArray(data) ? data : []))
      .catch(e => setBunkerError(String(e)))
      .finally(() => setBunkerLoading(false))
  }, [])

  const filteredBunker = bunkerAll.filter(r => {
    const d = (r.date_commenced ?? '').slice(0, 10)
    return d >= fromDate && d <= toDate
  })
  const bunkerOps = groupBunkerOps(filteredBunker)

  // ── Tab 3: Consumption ─────────────────────────────────────────────────────

  const [consumptionData, setConsumptionData] = useState<ConsumptionRow[]>([])
  const [consLoading, setConsLoading] = useState(false)
  const [consError, setConsError] = useState('')
  const [consFetched, setConsFetched] = useState(false)

  const fetchConsumption = useCallback(async (from: string, to: string) => {
    if (!from || !to) return
    setConsLoading(true)
    setConsError('')
    try {
      const r = await fetch(`/api/consumption?from=${from}&to=${to}`)
      if (!r.ok) throw new Error(await r.text())
      setConsumptionData(await r.json())
    } catch (e) {
      setConsError(String(e))
    } finally {
      setConsLoading(false)
      setConsFetched(true)
    }
  }, [])

  useEffect(() => {
    if (fromDate && toDate) fetchConsumption(fromDate, toDate)
  }, [fromDate, toDate, fetchConsumption])

  // ── Derived: ROB report ────────────────────────────────────────────────────

  const soundingMap = new Map((robData?.soundings ?? []).map(s => [s.tank_key, s]))

  const catTotals = CATEGORIES.map(cat => {
    let vol = 0, weight = 0
    for (const t of ALL_TANKS.filter(t => t.category === cat)) {
      const s = soundingMap.get(t.key)
      if (s) { vol += s.volume_m3; weight += s.weight_mt }
    }
    return { cat, vol, weight }
  })
  const grandVolume = catTotals.reduce((s, c) => s + c.vol, 0)
  const grandWeight = catTotals.reduce((s, c) => s + c.weight, 0)

  // ── Derived: Consumption report ────────────────────────────────────────────

  const consTotalStart  = consumptionData.reduce((s, r) => s + r.rob_start, 0)
  const consTotalIn     = consumptionData.reduce((s, r) => s + r.bunker_in, 0)
  const consTotalOut    = consumptionData.reduce((s, r) => s + r.bunker_out, 0)
  const consTotalEnd    = consumptionData.reduce((s, r) => s + r.rob_end, 0)
  const consTotalNet    = consumptionData.reduce((s, r) => s + r.net_consumption, 0)
  const hasNegative     = consumptionData.some(r => r.net_consumption < 0)

  const dayCount =
    fromDate && toDate
      ? Math.max(1, Math.round((new Date(toDate).getTime() - new Date(fromDate).getTime()) / 86400000))
      : 1
  const avgDaily = consTotalNet / dayCount

  // ── Shared date-range bar (Bunker IN + Consumption) ────────────────────────

  function DateRangeBar({ onExport }: { onExport: () => void }) {
    return (
      <div className="flex items-center gap-3 print:hidden flex-wrap">
        <label className="text-sm text-slate-300">From</label>
        <input
          type="date"
          value={fromDate}
          onChange={e => setFromDate(e.target.value)}
          className="bg-slate-700 border border-slate-600 text-white text-sm rounded px-2 py-1"
        />
        <label className="text-sm text-slate-300">To</label>
        <input
          type="date"
          value={toDate}
          onChange={e => setToDate(e.target.value)}
          className="bg-slate-700 border border-slate-600 text-white text-sm rounded px-2 py-1"
        />
        <div className="ml-auto flex gap-2">
          <button
            onClick={() => window.print()}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 text-white rounded"
          >
            <Printer size={14} /> Print
          </button>
          <button
            onClick={onExport}
            className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 text-white rounded"
          >
            <Download size={14} /> Export JSON
          </button>
        </div>
      </div>
    )
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col gap-4">
      {/* Page header */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg px-5 py-3 print:bg-white print:border-slate-300">
        <h1 className="text-white text-xl font-bold print:text-black">Reports</h1>
        <p className="text-slate-400 text-sm print:text-slate-600">{VESSEL_NAME}</p>
      </div>

      <Tabs defaultValue="rob">
        <TabsList className="print:hidden">
          <TabsTrigger value="rob">Daily ROB</TabsTrigger>
          <TabsTrigger value="bunker-in">Bunker IN</TabsTrigger>
          <TabsTrigger value="consumption">Consumption</TabsTrigger>
        </TabsList>

        {/* ═══ Tab 1 — Daily ROB ═══════════════════════════════════════════════ */}
        <TabsContent value="rob">
          <div className="flex flex-col gap-4 mt-3">

            {/* Controls */}
            <div className="flex items-center gap-3 print:hidden flex-wrap">
              <label className="text-sm text-slate-300">Date</label>
              <input
                type="date"
                value={robDate}
                onChange={e => setRobDate(e.target.value)}
                className="bg-slate-700 border border-slate-600 text-white text-sm rounded px-2 py-1"
              />
              <div className="ml-auto flex gap-2">
                <button
                  onClick={() => window.print()}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 text-white rounded"
                >
                  <Printer size={14} /> Print
                </button>
                <button
                  onClick={() => exportJson(robData, `rob-${robDate}.json`)}
                  className="flex items-center gap-1.5 px-3 py-1.5 text-sm bg-slate-700 hover:bg-slate-600 text-white rounded"
                >
                  <Download size={14} /> Export JSON
                </button>
              </div>
            </div>

            {/* Print header */}
            <div className="hidden print:block mb-2">
              <div className="font-semibold text-base">{VESSEL_NAME} — Daily ROB Report</div>
              <div className="text-sm">Date: {robDate}</div>
              {robData?.port  && <div className="text-sm">Port: {robData.port}</div>}
              {robData?.notes && <div className="text-sm">Notes: {robData.notes}</div>}
              <div className="text-xs text-slate-500 mt-1">Generated: {generatedAt}</div>
            </div>

            {robLoading && <p className="text-slate-400 text-sm">Loading…</p>}
            {robError   && <p className="text-red-400 text-sm">{robError}</p>}

            {!robLoading && !robError && robFetched && !robData && (
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-8 text-center print:border-slate-300">
                <p className="text-slate-400">No sounding log found for {robDate}.</p>
              </div>
            )}

            {!robLoading && robData && (
              <div className="bg-slate-800 border border-slate-700 rounded-lg overflow-hidden print:bg-white print:border-slate-300">
                {/* Port / notes strip (screen only — print header covers this) */}
                {(robData.port || robData.notes) && (
                  <div className="px-4 py-2 border-b border-slate-700 flex gap-6 text-sm print:hidden">
                    {robData.port  && <span className="text-slate-300"><span className="text-slate-500">Port: </span>{robData.port}</span>}
                    {robData.notes && <span className="text-slate-300"><span className="text-slate-500">Notes: </span>{robData.notes}</span>}
                  </div>
                )}

                <Table>
                  <TableHeader>
                    <TableRow className="border-slate-700 print:border-slate-300">
                      <TableHead className="text-slate-300 print:text-black">Tank</TableHead>
                      <TableHead className="text-slate-300 print:text-black text-right">Sounding (m)</TableHead>
                      <TableHead className="text-slate-300 print:text-black text-right">Density</TableHead>
                      <TableHead className="text-slate-300 print:text-black text-right">Volume (m³)</TableHead>
                      <TableHead className="text-slate-300 print:text-black text-right">Weight (MT)</TableHead>
                      <TableHead className="text-slate-300 print:text-black text-right">% Full</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {CATEGORIES.map(cat => {
                      const catTanks = ALL_TANKS.filter(t => t.category === cat)
                      const total = catTotals.find(c => c.cat === cat)!
                      return (
                        <Fragment key={cat}>
                          {/* Category header */}
                          <TableRow className="bg-slate-700/50 print:bg-slate-100 border-slate-700 print:border-slate-300">
                            <TableCell
                              colSpan={6}
                              className="text-slate-300 print:text-black font-semibold text-xs uppercase tracking-wide py-1.5 px-3"
                            >
                              {cat}
                            </TableCell>
                          </TableRow>

                          {/* Tank rows */}
                          {catTanks.map(tank => {
                            const s = soundingMap.get(tank.key)
                            const dim = s ? 'text-slate-200 print:text-black' : 'text-slate-500 print:text-slate-400'
                            return (
                              <TableRow
                                key={tank.key}
                                className="border-slate-700 print:border-slate-300 hover:bg-slate-700/30"
                              >
                                <TableCell className="text-slate-200 print:text-black">
                                  {tank.tankName}
                                  {tank.incomplete && (
                                    <span className="ml-2 text-amber-400 print:text-amber-700 text-xs">
                                      ⚠ incomplete data
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className={`text-right ${dim}`}>
                                  {s ? s.sounding_m.toFixed(3) : '—'}
                                </TableCell>
                                <TableCell className={`text-right ${dim}`}>
                                  {s ? s.density.toFixed(3) : '—'}
                                </TableCell>
                                <TableCell className={`text-right ${dim}`}>
                                  {s ? fmt2(s.volume_m3) : '—'}
                                </TableCell>
                                <TableCell className={`text-right font-medium ${s ? 'text-white print:text-black' : dim}`}>
                                  {s ? fmt2(s.weight_mt) : '—'}
                                </TableCell>
                                <TableCell className={`text-right ${dim}`}>
                                  {s ? fmtPct(s.pct_full) : '—'}
                                </TableCell>
                              </TableRow>
                            )
                          })}

                          {/* Category subtotal */}
                          <TableRow className="bg-slate-700/30 print:bg-slate-50 border-t border-slate-600 print:border-slate-400">
                            <TableCell className="text-slate-300 print:text-black font-medium text-sm pl-3">
                              Subtotal — {cat}
                            </TableCell>
                            <TableCell /><TableCell />
                            <TableCell className="text-right text-slate-200 print:text-black font-medium">
                              {fmt2(total.vol)}
                            </TableCell>
                            <TableCell className="text-right text-white print:text-black font-semibold">
                              {fmt2(total.weight)}
                            </TableCell>
                            <TableCell />
                          </TableRow>
                        </Fragment>
                      )
                    })}
                  </TableBody>
                  <TableFooter>
                    <TableRow className="border-slate-600 print:border-slate-400">
                      <TableCell className="text-white print:text-black font-bold">GRAND TOTAL</TableCell>
                      <TableCell /><TableCell />
                      <TableCell className="text-right text-white print:text-black font-bold">{fmt2(grandVolume)}</TableCell>
                      <TableCell className="text-right text-white print:text-black font-bold">{fmt2(grandWeight)}</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableFooter>
                </Table>
              </div>
            )}
          </div>
        </TabsContent>

        {/* ═══ Tab 2 — Bunker IN ═══════════════════════════════════════════════ */}
        <TabsContent value="bunker-in">
          <div className="flex flex-col gap-4 mt-3">

            <DateRangeBar
              onExport={() => exportJson(filteredBunker, `bunker-in-${fromDate}-to-${toDate}.json`)}
            />

            {/* Print header */}
            <div className="hidden print:block mb-2">
              <div className="font-semibold text-base">{VESSEL_NAME} — Bunker IN Report</div>
              <div className="text-sm">Period: {fromDate} to {toDate}</div>
              <div className="text-xs text-slate-500 mt-1">Generated: {generatedAt}</div>
            </div>

            {bunkerLoading && <p className="text-slate-400 text-sm">Loading…</p>}
            {bunkerError   && <p className="text-red-400 text-sm">{bunkerError}</p>}

            {!bunkerLoading && !bunkerError && fromDate && bunkerOps.length === 0 && (
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-8 text-center print:border-slate-300">
                <p className="text-slate-400">No bunker IN operations in the selected range.</p>
              </div>
            )}

            {bunkerOps.map((op, idx) => {
              const head = op[0]
              const sortedRows = sortByTankOrder(op)
              const totalMt    = op.reduce((s, r) => s + (r.quantity_mt    ?? 0), 0)
              const totalUsgal = op.reduce((s, r) => s + (r.quantity_usgal ?? 0), 0)

              return (
                <div
                  key={idx}
                  className="bg-slate-800 border border-slate-700 rounded-lg overflow-hidden print:bg-white print:border-slate-400 print:break-inside-avoid"
                >
                  {/* Operation header */}
                  <div className="px-4 py-3 border-b border-slate-700 print:border-slate-300">
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
                      <span className="text-white print:text-black font-semibold">
                        BDN: {head.bdn_number || '—'}
                      </span>
                      <span className="text-slate-300 print:text-black">
                        Supplier: {head.supplier || '—'}
                      </span>
                      <span className="text-slate-300 print:text-black">
                        Barge / Terminal: {head.barge_name || '—'}
                      </span>
                      <span className="text-slate-300 print:text-black">
                        Port: {head.port_location || '—'}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-x-6 gap-y-1 text-sm mt-1 text-slate-400 print:text-slate-600">
                      <span>Commenced: {head.date_commenced || '—'}</span>
                      <span>Completed: {head.date_completed || '—'}</span>
                      <span>Grade: {head.fuel_grade || '—'}</span>
                      <span>Density: {head.density ? head.density.toFixed(3) : '—'} t/m³</span>
                      {head.temp_c    != null && <span>Temp: {head.temp_c} °C</span>}
                      {head.viscosity != null && <span>Viscosity: {head.viscosity} cSt</span>}
                    </div>
                  </div>

                  {/* Tank allocation table */}
                  <Table>
                    <TableHeader>
                      <TableRow className="border-slate-700 print:border-slate-300">
                        <TableHead className="text-slate-300 print:text-black">Tank</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">Qty (MT)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">Qty (US gal)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">Sounding before (m)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">Sounding after (m)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">ROB before (MT)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">ROB after (MT)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {sortedRows.map(r => (
                        <TableRow key={r.id} className="border-slate-700 print:border-slate-300">
                          <TableCell className="text-slate-200 print:text-black">
                            {TANK_NAME_MAP.get(r.tank_key) ?? r.tank_key}
                          </TableCell>
                          <TableCell className="text-right text-white print:text-black font-medium">
                            {fmt2(r.quantity_mt)}
                          </TableCell>
                          <TableCell className="text-right text-slate-200 print:text-black">
                            {usGalDisplay(r.quantity_mt, r.quantity_usgal, r.density)}
                          </TableCell>
                          <TableCell className="text-right text-slate-200 print:text-black">
                            {r.sounding_before_m != null ? r.sounding_before_m.toFixed(3) : '—'}
                          </TableCell>
                          <TableCell className="text-right text-slate-200 print:text-black">
                            {r.sounding_after_m != null ? r.sounding_after_m.toFixed(3) : '—'}
                          </TableCell>
                          <TableCell className="text-right text-slate-200 print:text-black">
                            {fmt2(r.rob_before_mt)}
                          </TableCell>
                          <TableCell className="text-right text-slate-200 print:text-black">
                            {fmt2(r.rob_after_mt)}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="border-slate-600 print:border-slate-400">
                        <TableCell className="text-white print:text-black font-bold">TOTAL</TableCell>
                        <TableCell className="text-right text-white print:text-black font-bold">
                          {fmt2(totalMt)}
                        </TableCell>
                        <TableCell className="text-right text-white print:text-black font-bold">
                          {usGalDisplay(totalMt, totalUsgal, head.density)}
                        </TableCell>
                        <TableCell colSpan={4} />
                      </TableRow>
                    </TableFooter>
                  </Table>

                  {/* Surveyor / remarks footer */}
                  {(head.surveyor || head.remarks) && (
                    <div className="px-4 py-2 border-t border-slate-700 print:border-slate-300 flex flex-wrap gap-6 text-sm">
                      {head.surveyor && (
                        <span className="text-slate-300 print:text-black">
                          <span className="text-slate-500 print:text-slate-500">Surveyor: </span>
                          {head.surveyor}
                        </span>
                      )}
                      {head.remarks && (
                        <span className="text-slate-300 print:text-black">
                          <span className="text-slate-500 print:text-slate-500">Remarks: </span>
                          {head.remarks}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </TabsContent>

        {/* ═══ Tab 3 — Consumption ══════════════════════════════════════════════ */}
        <TabsContent value="consumption">
          <div className="flex flex-col gap-4 mt-3">

            <DateRangeBar
              onExport={() => exportJson(consumptionData, `consumption-${fromDate}-to-${toDate}.json`)}
            />

            {/* Print header */}
            <div className="hidden print:block mb-2">
              <div className="font-semibold text-base">{VESSEL_NAME} — Consumption Report</div>
              <div className="text-sm">Period: {fromDate} to {toDate} ({dayCount} days)</div>
              <div className="text-xs text-slate-500 mt-1">Generated: {generatedAt}</div>
            </div>

            {consLoading && <p className="text-slate-400 text-sm">Loading…</p>}
            {consError   && <p className="text-red-400 text-sm">{consError}</p>}

            {!consLoading && !consError && consFetched && consumptionData.length === 0 && (
              <div className="bg-slate-800 border border-slate-700 rounded-lg p-8 text-center print:border-slate-300">
                <p className="text-slate-400">No consumption data available for the selected range.</p>
              </div>
            )}

            {!consLoading && consumptionData.length > 0 && (
              <>
                <div className="bg-slate-800 border border-slate-700 rounded-lg overflow-hidden print:bg-white print:border-slate-300">
                  <Table>
                    <TableHeader>
                      <TableRow className="border-slate-700 print:border-slate-300">
                        <TableHead className="text-slate-300 print:text-black">Tank</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">ROB Start (MT)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">Bunker IN (MT)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">Bunker OUT (MT)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">ROB End (MT)</TableHead>
                        <TableHead className="text-slate-300 print:text-black text-right">Net Consumption (MT)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {consumptionData.map(r => {
                        const neg = r.net_consumption < 0
                        return (
                          <TableRow
                            key={r.tank_key}
                            className={`border-slate-700 print:border-slate-300 ${
                              neg
                                ? 'bg-amber-950/40 print:bg-amber-50 hover:bg-amber-950/50'
                                : 'hover:bg-slate-700/30'
                            }`}
                          >
                            <TableCell className={neg ? 'text-amber-300 print:text-amber-900' : 'text-slate-200 print:text-black'}>
                              {r.tank_name}
                            </TableCell>
                            <TableCell className={`text-right ${neg ? 'text-amber-300 print:text-amber-900' : 'text-slate-200 print:text-black'}`}>
                              {fmt2(r.rob_start)}
                            </TableCell>
                            <TableCell className={`text-right ${neg ? 'text-amber-300 print:text-amber-900' : 'text-slate-200 print:text-black'}`}>
                              {fmt2(r.bunker_in)}
                            </TableCell>
                            <TableCell className={`text-right ${neg ? 'text-amber-300 print:text-amber-900' : 'text-slate-200 print:text-black'}`}>
                              {fmt2(r.bunker_out)}
                            </TableCell>
                            <TableCell className={`text-right ${neg ? 'text-amber-300 print:text-amber-900' : 'text-slate-200 print:text-black'}`}>
                              {fmt2(r.rob_end)}
                            </TableCell>
                            <TableCell className={`text-right font-semibold ${neg ? 'text-amber-400 print:text-amber-900' : 'text-white print:text-black'}`}>
                              {fmt2(r.net_consumption)}
                            </TableCell>
                          </TableRow>
                        )
                      })}
                    </TableBody>
                    <TableFooter>
                      <TableRow className="border-slate-600 print:border-slate-400">
                        <TableCell className="text-white print:text-black font-bold">TOTAL</TableCell>
                        <TableCell className="text-right text-white print:text-black font-bold">{fmt2(consTotalStart)}</TableCell>
                        <TableCell className="text-right text-white print:text-black font-bold">{fmt2(consTotalIn)}</TableCell>
                        <TableCell className="text-right text-white print:text-black font-bold">{fmt2(consTotalOut)}</TableCell>
                        <TableCell className="text-right text-white print:text-black font-bold">{fmt2(consTotalEnd)}</TableCell>
                        <TableCell className="text-right text-white print:text-black font-bold">{fmt2(consTotalNet)}</TableCell>
                      </TableRow>
                    </TableFooter>
                  </Table>
                </div>

                {/* Summary stats */}
                <div className="flex gap-4 flex-wrap">
                  <div className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-3 print:bg-white print:border-slate-300">
                    <div className="text-xs text-slate-500 uppercase tracking-wide">Total Net Consumption</div>
                    <div className="text-white print:text-black font-bold text-lg">{fmt2(consTotalNet)} MT</div>
                  </div>
                  <div className="bg-slate-800 border border-slate-700 rounded-lg px-4 py-3 print:bg-white print:border-slate-300">
                    <div className="text-xs text-slate-500 uppercase tracking-wide">Avg Daily Consumption</div>
                    <div className="text-white print:text-black font-bold text-lg">{fmt2(avgDaily)} MT/day</div>
                    <div className="text-xs text-slate-400 print:text-slate-500">over {dayCount} days</div>
                  </div>
                </div>

                {/* Negative consumption explanation */}
                {hasNegative && (
                  <div className="bg-amber-950/30 border border-amber-700 rounded-lg p-3 text-sm text-amber-300 print:bg-amber-50 print:border-amber-400 print:text-amber-900">
                    ⚠ One or more tanks show negative net consumption. This typically occurs when a bunker IN or OUT
                    operation was recorded but the daily sounding log was not updated — bunkering records do not
                    automatically adjust the running ROB until a new daily sounding is entered.
                  </div>
                )}
              </>
            )}
          </div>
        </TabsContent>
      </Tabs>
    </div>
  )
}
