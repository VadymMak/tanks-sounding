'use client'

import { Trash2, ChevronDown, ChevronRight } from 'lucide-react'
import { useState } from 'react'

export interface BunkerHistoryItem {
  id: number
  date: string
  tank_key: string
  quantity_mt: number
  quantity_usgal: number
  fuel_grade: string
  supplier?: string
  receiving_installation?: string
  bdn_number?: string
  delivery_note?: string
}

interface Props {
  items: BunkerHistoryItem[]
  type: 'in' | 'out'
  onDelete: (ids: number[]) => void
}

const GRADE_COLORS: Record<string, string> = {
  VLSFO: 'bg-amber-900 text-amber-300',
  HFO:   'bg-orange-900 text-orange-300',
  MGO:   'bg-blue-900 text-blue-300',
  LSMGO: 'bg-blue-900 text-blue-300',
}

export default function BunkerHistoryLog({ items, type, onDelete }: Props) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({})

  if (items.length === 0) {
    return (
      <div className="text-slate-500 text-sm text-center py-6 bg-slate-900 rounded-lg border border-slate-700">
        No records yet
      </div>
    )
  }

  // Group by date_commenced — all tanks from one operation share the same value
  const groupMap: Record<string, BunkerHistoryItem[]> = {}
  for (const item of items) {
    const key = item.date
    if (!groupMap[key]) groupMap[key] = []
    groupMap[key].push(item)
  }
  const groups = Object.entries(groupMap).sort(([a], [b]) => b.localeCompare(a))

  function toggle(key: string) {
    setExpanded(prev => ({ ...prev, [key]: !prev[key] }))
  }

  return (
    <div className="rounded-lg border border-slate-700 overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-slate-800 text-slate-400 text-xs">
            <th className="w-6 px-2 py-2" />
            <th className="text-left px-3 py-2">Date / Time</th>
            <th className="text-left px-3 py-2">{type === 'in' ? 'Supplier' : 'Installation'}</th>
            <th className="text-left px-3 py-2">Grade</th>
            <th className="text-right px-3 py-2">Total MT</th>
            <th className="text-right px-3 py-2">Total US Gal</th>
            <th className="text-left px-3 py-2">{type === 'in' ? 'BDN' : 'Ref'}</th>
            <th className="w-10 px-3 py-2" />
          </tr>
        </thead>
        <tbody>
          {groups.map(([key, groupItems]) => {
            const first = groupItems[0]
            const totalMt = groupItems.reduce((s, i) => s + (i.quantity_mt ?? 0), 0)
            const totalUsgal = groupItems.reduce((s, i) => s + (i.quantity_usgal ?? 0), 0)
            const isOpen = expanded[key] !== false // default open
            const ids = groupItems.map(i => i.id)
            const ref = first.bdn_number ?? first.delivery_note ?? '—'
            const party = first.supplier ?? first.receiving_installation ?? '—'

            return [
              // Operation row
              <tr
                key={`op-${key}`}
                className="border-t border-slate-700 hover:bg-slate-800/40 cursor-pointer"
                onClick={() => toggle(key)}
              >
                <td className="px-2 py-2 text-slate-500">
                  {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </td>
                <td className="px-3 py-2 text-slate-200 text-xs font-medium whitespace-nowrap">
                  {first.date?.slice(0, 16)}
                </td>
                <td className="px-3 py-2 text-slate-300 text-xs">{party}</td>
                <td className="px-3 py-2 text-xs">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${GRADE_COLORS[first.fuel_grade] ?? 'bg-slate-700 text-slate-300'}`}>
                    {first.fuel_grade}
                  </span>
                </td>
                <td className={`px-3 py-2 text-right font-mono text-xs font-bold ${type === 'in' ? 'text-emerald-400' : 'text-red-400'}`}>
                  {type === 'in' ? '+' : '-'}{totalMt.toFixed(2)}
                </td>
                <td className={`px-3 py-2 text-right font-mono text-xs ${type === 'in' ? 'text-emerald-400/70' : 'text-red-400/70'}`}>
                  {type === 'in' ? '+' : '-'}{totalUsgal.toFixed(0)}
                </td>
                <td className="px-3 py-2 text-slate-500 text-xs">{ref}</td>
                <td className="px-3 py-2">
                  <button
                    onClick={e => { e.stopPropagation(); onDelete(ids) }}
                    className="text-slate-600 hover:text-red-400 transition-colors"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>,

              // Tank detail rows (shown when expanded)
              ...(isOpen ? groupItems.map(item => (
                <tr key={`tank-${item.id}`} className="bg-slate-900/60 border-t border-slate-800">
                  <td />
                  <td className="px-3 py-1.5 pl-8 text-slate-500 text-[11px]">↳ {item.tank_key}</td>
                  <td colSpan={3} className={`px-3 py-1.5 text-right font-mono text-[11px] ${type === 'in' ? 'text-emerald-500' : 'text-red-500'}`}>
                    {type === 'in' ? '+' : '-'}{item.quantity_mt?.toFixed(3)} MT
                  </td>
                  <td className={`px-3 py-1.5 text-right font-mono text-[11px] ${type === 'in' ? 'text-emerald-500/60' : 'text-red-500/60'}`}>
                    {type === 'in' ? '+' : '-'}{item.quantity_usgal?.toFixed(0)}
                  </td>
                  <td colSpan={2} />
                </tr>
              )) : []),
            ]
          })}
        </tbody>
      </table>
    </div>
  )
}
