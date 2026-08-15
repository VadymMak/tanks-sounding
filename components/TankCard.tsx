'use client'

import { useState, useEffect } from 'react'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Minus } from 'lucide-react'

export interface TankCardData {
  tankKey: string
  tankName: string
  category: string
  maxCapacity: number
  maxSounding: number
  sounding_m: number
  density: number
  volume_m3: number
  weight_mt: number
  pct_full: number
  yesterdayRob?: number
}

interface Props {
  data: TankCardData
  onChange: (tankKey: string, sounding: number, density: number) => void
  onDeduct: (tankKey: string, amountMt: number) => void
}

const CAT_COLORS: Record<string, string> = {
  'Fuel Oil': 'bg-amber-500',
  'Lub. Oil': 'bg-blue-500',
  'Bilge/Sludge': 'bg-slate-500',
}

const CAT_BAR: Record<string, string> = {
  'Fuel Oil': 'bg-amber-400',
  'Lub. Oil': 'bg-blue-400',
  'Bilge/Sludge': 'bg-slate-400',
}

export default function TankCard({ data, onChange, onDeduct }: Props) {
  const [soundingInput, setSoundingInput] = useState(
    data.sounding_m > 0 ? String(data.sounding_m) : ''
  )
  const [densityInput, setDensityInput] = useState(String(data.density))
  const [deductInput, setDeductInput] = useState('')

  useEffect(() => {
    setSoundingInput(data.sounding_m > 0 ? String(data.sounding_m) : '')
  }, [data.sounding_m])

  function handleSoundingBlur() {
    const s = parseFloat(soundingInput)
    const d = parseFloat(densityInput)
    if (!isNaN(s) && !isNaN(d)) onChange(data.tankKey, s, d)
  }

  function handleDensityBlur() {
    const s = parseFloat(soundingInput)
    const d = parseFloat(densityInput)
    if (!isNaN(s) && !isNaN(d)) onChange(data.tankKey, s, d)
  }

  function handleDeduct() {
    const amt = parseFloat(deductInput)
    if (!isNaN(amt) && amt > 0) {
      onDeduct(data.tankKey, amt)
      setDeductInput('')
    }
  }

  const delta =
    data.yesterdayRob !== undefined
      ? data.weight_mt - data.yesterdayRob
      : null

  const pct = Math.min(100, Math.max(0, data.pct_full))
  const catColor = CAT_COLORS[data.category] ?? 'bg-slate-500'
  const barColor = CAT_BAR[data.category] ?? 'bg-slate-400'

  return (
    <div data-tank={data.tankKey}
      className="bg-slate-800 border border-slate-700 rounded-lg p-3 flex flex-col gap-2">
      {/* Header */}
      <div className="flex items-start justify-between gap-1">
        <div>
          <p className="text-white text-xs font-semibold leading-tight">{data.tankName}</p>
          <p className="text-slate-400 text-[10px]">{data.category}</p>
        </div>
        <Badge className={`${catColor} text-white border-0 text-[10px] shrink-0`}>
          {data.maxCapacity.toFixed(1)} m³
        </Badge>
      </div>

      {/* Fill bar */}
      <div className="w-full h-1.5 bg-slate-700 rounded-full overflow-hidden">
        <div
          className={`h-full ${barColor} rounded-full transition-all`}
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Inputs */}
      <div className="grid grid-cols-2 gap-1.5">
        <div>
          <label className="text-[10px] text-slate-400">
            Sounding (m){data.maxSounding ? <span className="text-slate-600"> / {data.maxSounding.toFixed(2)}</span> : null}
          </label>
          <Input
            value={soundingInput}
            onChange={e => setSoundingInput(e.target.value)}
            onBlur={handleSoundingBlur}
            onKeyDown={e => e.key === 'Enter' && handleSoundingBlur()}
            className="h-7 text-xs bg-slate-700 border-slate-600 text-white"
            placeholder="0.00"
          />
        </div>
        <div>
          <label className="text-[10px] text-slate-400">Density</label>
          <Input
            value={densityInput}
            onChange={e => setDensityInput(e.target.value)}
            onBlur={handleDensityBlur}
            onKeyDown={e => e.key === 'Enter' && handleDensityBlur()}
            className="h-7 text-xs bg-slate-700 border-slate-600 text-white"
          />
        </div>
      </div>

      {/* Calculated results */}
      <div className="grid grid-cols-3 gap-1 text-center">
        <div className="bg-slate-900 rounded p-1">
          <p className="text-[10px] text-slate-400">Vol m³</p>
          <p className="text-xs text-white font-mono">{data.volume_m3.toFixed(2)}</p>
        </div>
        <div className="bg-slate-900 rounded p-1">
          <p className="text-[10px] text-slate-400">ROB MT</p>
          <p className="text-xs text-white font-mono">{data.weight_mt.toFixed(2)}</p>
        </div>
        <div className="bg-slate-900 rounded p-1">
          <p className="text-[10px] text-slate-400">% Full</p>
          <p className="text-xs text-white font-mono">{pct.toFixed(1)}%</p>
        </div>
      </div>

      {/* Delta vs yesterday */}
      {delta !== null && (
        <p className={`text-[10px] text-center ${delta < 0 ? 'text-red-400' : delta > 0 ? 'text-emerald-400' : 'text-slate-400'}`}>
          {delta >= 0 ? '+' : ''}{delta.toFixed(2)} MT vs yesterday
        </p>
      )}

      {/* Quick deduction */}
      <div className="flex gap-1 mt-0.5">
        <Input
          value={deductInput}
          onChange={e => setDeductInput(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && handleDeduct()}
          className="h-6 text-xs bg-slate-900 border-slate-600 text-white flex-1"
          placeholder="Deduct MT…"
        />
        <button
          onClick={handleDeduct}
          className="h-6 w-6 flex items-center justify-center rounded bg-red-700 hover:bg-red-600 text-white shrink-0"
        >
          <Minus size={12} />
        </button>
      </div>
    </div>
  )
}
