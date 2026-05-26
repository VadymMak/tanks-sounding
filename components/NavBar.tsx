'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { cn } from '@/lib/utils'

const navItems = [
  { href: '/', label: 'Daily Sounding' },
  { href: '/consumption', label: 'Consumption' },
  { href: '/bunker-in', label: 'Bunker IN' },
  { href: '/bunker-out', label: 'Bunker OUT' },
  { href: '/history', label: 'History' },
  { href: '/reports', label: 'Reports' },
]

export default function NavBar() {
  const pathname = usePathname()
  const [visible, setVisible] = useState(true)
  const lastY = useRef(0)

  useEffect(() => {
    function onScroll() {
      const y = window.scrollY
      if (y < 10) { setVisible(true); lastY.current = y; return }
      if (y > lastY.current + 6) setVisible(false)
      else if (y < lastY.current - 6) setVisible(true)
      lastY.current = y
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <>
      <nav className={cn(
        'fixed top-0 left-0 right-0 z-50',
        'bg-slate-900/95 backdrop-blur border-b border-slate-700',
        'transition-transform duration-300 ease-in-out',
        visible ? 'translate-y-0' : '-translate-y-full'
      )}>
        <div className="max-w-screen-2xl mx-auto px-4 flex items-center gap-1 h-12">
          {navItems.map((item, i) => {
            const isActive = pathname === item.href
            const addSep = i === 1 || i === 3 || i === 4
            return (
              <div key={item.href} className="flex items-center gap-1">
                {addSep && <span className="text-slate-600 select-none mx-1">|</span>}
                <Link
                  href={item.href}
                  className={cn(
                    'px-3 py-1.5 rounded text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:text-white hover:bg-slate-700'
                  )}
                >
                  {item.label}
                </Link>
              </div>
            )
          })}
        </div>
      </nav>
      {/* spacer keeps content below the fixed nav */}
      <div className="h-12" />
    </>
  )
}
