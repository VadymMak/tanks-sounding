import soundingData from '../sounding_data.json'
import { BUNKER_CATEGORIES } from './vessel'

/**
 * Sounding tables for this vessel.
 *
 * IMPORTANT — these tables are single-condition ("No Trim, No Heel").
 * Volume is a function of sounding ALONE; there is no trim dimension in the
 * source data, so there is nothing to interpolate a trim correction against.
 * Interpolation here is linear in sounding only. Do not reintroduce a trim
 * argument unless the vessel's trim-corrected tables are actually added to
 * sounding_data.json.
 */

export interface TankData {
  tankName: string
  category: string
  contents: string
  defaultDensity: number
  maxCapacity: number
  maxSounding: number
  /** Rows of [sounding_m, volume_m3], ascending, from the stability booklet. */
  table: number[][]
  /** Present when the source page was truncated — see the value for details. */
  incomplete?: string
}

export interface TankSummary {
  key: string
  tankName: string
  category: string
  contents: string
  maxCapacity: number
  maxSounding: number
  defaultDensity: number
  incomplete?: string
}

const tanks = soundingData.tanks as Record<string, TankData>

/**
 * Fixed display order. This is a domain rule: every tank list in the app —
 * daily page, bunker allocation, reports — renders in this order.
 */
export const TANK_ORDER: string[] = soundingData.tankOrder as string[]

export const SOUNDING_SOURCE = soundingData.source as string
export const SOUNDING_CONDITION = soundingData.condition as string

function clamp(val: number, min: number, max: number) {
  return Math.min(Math.max(val, min), max)
}

/**
 * Volume (m³) for a given sounding (m). Linear interpolation between the two
 * bracketing table rows. Soundings outside the table are clamped to its ends.
 */
export function getVolume(tankKey: string, sounding_m: number): number {
  const tank = tanks[tankKey]
  if (!tank) return 0

  const table = tank.table
  if (!table || table.length === 0) return 0
  if (!Number.isFinite(sounding_m)) return 0

  const s = clamp(sounding_m, table[0][0], table[table.length - 1][0])

  for (let i = 0; i < table.length - 1; i++) {
    const [s0, v0] = table[i]
    const [s1, v1] = table[i + 1]
    if (s >= s0 && s <= s1) {
      const ds = s1 > s0 ? (s - s0) / (s1 - s0) : 0
      return Math.max(0, v0 + ds * (v1 - v0))
    }
  }
  return Math.max(0, table[table.length - 1][1])
}

/**
 * Reverse lookup: sounding (m) that corresponds to a given volume (m³).
 * Used to back-calculate a new sounding after consumption or a bunker
 * operation. Volumes outside the table are clamped to its ends.
 */
export function getSounding(tankKey: string, volume_m3: number): number {
  const tank = tanks[tankKey]
  if (!tank) return 0

  const table = tank.table
  if (!table || table.length === 0) return 0
  if (!Number.isFinite(volume_m3)) return 0

  const v = clamp(volume_m3, table[0][1], table[table.length - 1][1])

  for (let i = 0; i < table.length - 1; i++) {
    const [s0, v0] = table[i]
    const [s1, v1] = table[i + 1]
    if (v >= v0 && v <= v1) {
      const dv = v1 > v0 ? (v - v0) / (v1 - v0) : 0
      return Math.max(0, s0 + dv * (s1 - s0))
    }
  }
  return table[table.length - 1][0]
}

export function getTankMeta(tankKey: string): TankData | null {
  return tanks[tankKey] ?? null
}

/** All tanks, always in the fixed display order. */
export function getAllTanks(): TankSummary[] {
  return TANK_ORDER.filter(key => tanks[key]).map(key => {
    const t = tanks[key]
    return {
      key,
      tankName: t.tankName,
      category: t.category,
      contents: t.contents,
      maxCapacity: t.maxCapacity,
      maxSounding: t.maxSounding,
      defaultDensity: t.defaultDensity,
      ...(t.incomplete ? { incomplete: t.incomplete } : {}),
    }
  })
}

export function getTanksByCategory(category: string): TankSummary[] {
  return getAllTanks().filter(t => t.category === category)
}

/** Categories present in this vessel's data, in display order. */
export function getCategories(): string[] {
  const seen: string[] = []
  for (const t of getAllTanks()) {
    if (!seen.includes(t.category)) seen.push(t.category)
  }
  return seen
}

/**
 * Density printed on this tank's booklet page. A starting value only — actual
 * ROB weight is always volume x the density the user enters, because bunkers
 * arrive at whatever density they arrive at.
 */
export function defaultDensityFor(tankKey: string): number {
  return tanks[tankKey]?.defaultDensity ?? 0.85
}

/** Fallback density per category, derived from the tank data itself. */
export const CATEGORY_DENSITY: Record<string, number> = (() => {
  const map: Record<string, number> = {}
  for (const t of Object.values(tanks)) {
    if (map[t.category] === undefined) map[t.category] = t.defaultDensity
  }
  return map
})()

export function pctFull(tankKey: string, volume_m3: number): number {
  const tank = tanks[tankKey]
  if (!tank || tank.maxCapacity <= 0) return 0
  return (volume_m3 / tank.maxCapacity) * 100
}

/** Tanks that bunker IN / OUT operate on, in fixed display order. */
export function getBunkerableTanks(): TankSummary[] {
  return getAllTanks().filter(t => BUNKER_CATEGORIES.includes(t.category))
}

/**
 * Starting density for bunker forms — the booklet density of this vessel's
 * primary bunkerable category. Always user-editable: a delivery arrives at
 * whatever density the BDN says.
 */
export const DEFAULT_BUNKER_DENSITY: number =
  CATEGORY_DENSITY[BUNKER_CATEGORIES[0]] ?? 0.85
