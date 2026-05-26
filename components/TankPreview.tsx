import { ArrowRight } from 'lucide-react'

interface Props {
  soundingBefore: number | null
  soundingAfter: number | null
  robBefore: number | null
  robAfter: number | null
  volBefore?: number | null
  volAfter?: number | null
}

function fmt(v: number | null, dec = 2) {
  return v !== null && v !== undefined ? v.toFixed(dec) : '—'
}

export default function TankPreview({
  soundingBefore,
  soundingAfter,
  robBefore,
  robAfter,
  volBefore,
  volAfter,
}: Props) {
  return (
    <div className="bg-slate-900 rounded-lg border border-slate-700 p-4">
      <p className="text-slate-400 text-xs mb-3 font-medium uppercase tracking-wide">Tank Update Preview</p>
      <div className="grid grid-cols-3 gap-2 text-center">
        {/* Sounding */}
        <div>
          <p className="text-[10px] text-slate-500 mb-1">Sounding (m)</p>
          <div className="flex items-center justify-center gap-1">
            <span className="text-sm font-mono text-slate-300">{fmt(soundingBefore)}</span>
            <ArrowRight size={12} className="text-slate-500" />
            <span className="text-sm font-mono text-white font-semibold">{fmt(soundingAfter)}</span>
          </div>
        </div>
        {/* Volume */}
        <div>
          <p className="text-[10px] text-slate-500 mb-1">Volume (m³)</p>
          <div className="flex items-center justify-center gap-1">
            <span className="text-sm font-mono text-slate-300">{fmt(volBefore ?? null)}</span>
            <ArrowRight size={12} className="text-slate-500" />
            <span className="text-sm font-mono text-white font-semibold">{fmt(volAfter ?? null)}</span>
          </div>
        </div>
        {/* ROB */}
        <div>
          <p className="text-[10px] text-slate-500 mb-1">ROB (MT)</p>
          <div className="flex items-center justify-center gap-1">
            <span className="text-sm font-mono text-slate-300">{fmt(robBefore)}</span>
            <ArrowRight size={12} className="text-slate-500" />
            <span className="text-sm font-mono text-white font-semibold">{fmt(robAfter)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}
