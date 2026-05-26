interface Props {
  mt: number | null
  usGal: number | null
  negative?: boolean
  label?: string
}

export default function DualResult({ mt, usGal, negative, label }: Props) {
  const safeSign = (v: number | null) => {
    if (v === null) return '—'
    if (v === 0) return '0'
    return (negative ? '-' : '') + Math.abs(v).toFixed(2)
  }

  return (
    <div className="grid grid-cols-2 gap-3">
      <div className={`rounded-lg p-3 text-center ${negative ? 'bg-red-950 border border-red-800' : 'bg-emerald-950 border border-emerald-800'}`}>
        <p className="text-xs text-slate-400 mb-0.5">{label ?? ''} MT</p>
        <p className={`text-xl font-bold font-mono ${negative ? 'text-red-400' : 'text-emerald-400'}`}>
          {safeSign(mt)}
        </p>
      </div>
      <div className={`rounded-lg p-3 text-center ${negative ? 'bg-red-950 border border-red-800' : 'bg-emerald-950 border border-emerald-800'}`}>
        <p className="text-xs text-slate-400 mb-0.5">{label ?? ''} US Gal</p>
        <p className={`text-xl font-bold font-mono ${negative ? 'text-red-400' : 'text-emerald-400'}`}>
          {safeSign(usGal)}
        </p>
      </div>
    </div>
  )
}
