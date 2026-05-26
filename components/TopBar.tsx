'use client'

import { useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Pencil, Check } from 'lucide-react'

interface Props {
  port: string
  trim: number | null
  date: string
  onPortChange?: (p: string) => void
}

export default function TopBar({ port, trim, date, onPortChange }: Props) {
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState(port)

  function commit() {
    setEditing(false)
    onPortChange?.(val)
  }

  const trimColor =
    trim === null
      ? 'bg-slate-600'
      : trim > 2
      ? 'bg-orange-500'
      : trim < 0
      ? 'bg-blue-500'
      : 'bg-emerald-600'

  return (
    <div className="bg-slate-800 border-b border-slate-700 px-4 py-2 flex items-center justify-between">
      <div className="flex items-center gap-3">
        <span className="text-white font-bold text-base tracking-wide">HERNIT BRILLIANCE</span>
        <span className="text-slate-400 text-sm">{date}</span>
      </div>

      <div className="flex items-center gap-3">
        {editing ? (
          <div className="flex items-center gap-1">
            <Input
              value={val}
              onChange={e => setVal(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && commit()}
              className="h-7 w-40 text-sm bg-slate-700 border-slate-600 text-white"
              autoFocus
            />
            <button onClick={commit} className="text-emerald-400 hover:text-emerald-300">
              <Check size={16} />
            </button>
          </div>
        ) : (
          <button
            onClick={() => setEditing(true)}
            className="flex items-center gap-1 text-slate-300 hover:text-white text-sm"
          >
            <span>{port || 'Set port…'}</span>
            <Pencil size={12} className="text-slate-500" />
          </button>
        )}

        <Badge className={`${trimColor} text-white border-0 text-xs`}>
          Trim: {trim !== null ? `${trim.toFixed(2)} m` : 'n/a'}
        </Badge>
      </div>
    </div>
  )
}
