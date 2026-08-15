import type { Metadata } from 'next'
import './globals.css'
import NavBar from '@/components/NavBar'
import { VESSEL } from '@/lib/vessel'

export const metadata: Metadata = {
  title: `${VESSEL.vesselName} — Vessel Management`,
  description: 'Local vessel sounding and bunker management',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="bg-slate-950 text-slate-100 antialiased min-h-screen font-sans">
        <NavBar />
        <main className="max-w-screen-2xl mx-auto px-4 py-6">{children}</main>
      </body>
    </html>
  )
}
