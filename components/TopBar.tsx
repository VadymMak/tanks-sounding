'use client'

import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { Pencil, Check } from 'lucide-react'
import { VESSEL_NAME } from '@/lib/vessel'

interface Props {
  port: string
  date: string
  onPortChange?: (p: string) => void
}

export default function TopBar({ port, date, onPortChange }: Props) {
  const [editing, setEditing] = useState(false)
  const [val, setVal] = useState(port)

  function commit() {
    setEditing(false)
    onPortChange?.(val)
  }

  return (
    <div className="bg-slate-800 border-b border-slate-700 px-4 py-2 flex items-center justify-between print:bg-white print:border-slate-300">
      <div className="flex items-center gap-3">
        <span className="text-white font-bold text-base tracking-wide print:text-black">
          {VESSEL_NAME}
        </span>
        <span className="text-slate-400 text-sm print:text-black">{date}</span>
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
            className="flex items-center gap-1 text-slate-300 hover:text-white text-sm print:text-black"
          >
            <span>{port || 'Set port…'}</span>
            <Pencil size={12} className="text-slate-500 print:hidden" />
          </button>
        )}
      </div>
    </div>
  )
}
