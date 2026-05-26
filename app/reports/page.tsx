import { FileText, Clock } from 'lucide-react'

const REPORT_FIELDS = {
  'Bunker Delivery Note (BDN)': [
    'Vessel name & IMO number',
    'Date and time of commencement / completion',
    'Supplier name and barge name',
    'BDN reference number',
    'Port / anchorage of bunkering',
    'Fuel grade (VLSFO / MGO / HFO / LSMGO)',
    'Quantity received (MT)',
    'Quantity received (US gallons)',
    'Density @ 15°C (t/m³)',
    'Temperature at time of measurement (°C)',
    'Viscosity (cSt)',
    'Sounding before / after (m)',
    'ROB before / after (MT)',
    'Volume before / after (m³)',
    'Receiving tank name and location',
    'Surveyor / independent witness name',
    'Remarks / notes',
  ],
  'Bunker OUT / Transfer Note': [
    'Vessel name',
    'Date and time of commencement / completion',
    'Receiving installation name',
    'Installation type (Vessel STS / Shore tank / Barge / Platform / Internal)',
    'Port / location',
    'Delivery note reference',
    'Fuel grade',
    'Quantity delivered (MT)',
    'Quantity delivered (US gallons)',
    'Density',
    'Sounding before / after (m)',
    'ROB before / after (MT)',
    'Delivering tank name',
    'Authorised by (name and rank)',
    'Purpose of transfer',
    'Remarks',
  ],
  'Daily Sounding Report': [
    'Date',
    'Port / position',
    'Vessel draft — forward (m)',
    'Vessel draft — aft (m)',
    'Trim (m)',
    'Per tank: tank name, sounding (m), density, volume (m³), ROB (MT), % full',
    'Total Diesel Oil ROB (MT)',
    'Total Lube Oil ROB (MT)',
    'Total Bilge / Sludge (m³)',
    '24-hour consumption (MT)',
  ],
  'Consumption Report': [
    'Date range (from / to)',
    'Per tank: ROB at start, Bunker IN received, Bunker OUT delivered, ROB at end, Net consumption',
    'Total net Diesel Oil consumption',
    'Total net Lube Oil consumption',
    'Bunker IN events within period',
    'Bunker OUT events within period',
  ],
}

export default function ReportsPage() {
  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="bg-slate-800 border border-slate-700 rounded-lg px-5 py-4 flex items-center gap-4">
        <div>
          <h1 className="text-white text-xl font-bold">Report Generator</h1>
          <p className="text-slate-400 text-sm mt-0.5">HERNIT BRILLIANCE — PDF and printable report exports</p>
        </div>
      </div>

      {/* Coming soon banner */}
      <div className="bg-slate-800 border border-slate-600 rounded-xl p-8 text-center">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-slate-700 mb-4">
          <Clock size={32} className="text-slate-400" />
        </div>
        <h2 className="text-white text-2xl font-bold mb-2">Coming Soon</h2>
        <p className="text-slate-400 max-w-md mx-auto">
          Report generation with PDF export, printable BDN templates, and voyage summary
          sheets is under development. All data is already being collected — report
          templates will be added in the next update.
        </p>
      </div>

      {/* Field lists */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {Object.entries(REPORT_FIELDS).map(([title, fields]) => (
          <div key={title} className="bg-slate-800 border border-slate-700 rounded-lg p-4">
            <div className="flex items-center gap-2 mb-3">
              <FileText size={16} className="text-blue-400 shrink-0" />
              <h3 className="text-white text-sm font-semibold">{title}</h3>
            </div>
            <ul className="space-y-1">
              {fields.map(field => (
                <li key={field} className="flex items-start gap-2 text-xs text-slate-400">
                  <span className="text-slate-600 mt-0.5 shrink-0">·</span>
                  {field}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}
