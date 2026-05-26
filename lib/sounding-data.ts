import soundingData from '../sounding_data.json'

interface TankData {
  tankName: string
  category: string
  maxCapacity: number
  trims: number[]
  table: number[][]
}

const tanks = soundingData.tanks as Record<string, TankData>
const TRIM_COLS = soundingData.trimColumns as number[]

function clamp(val: number, min: number, max: number) {
  return Math.min(Math.max(val, min), max)
}

/**
 * Bilinear interpolation: find volume (m³) given tank, sounding (m), and trim (m)
 */
export function getVolume(tankKey: string, sounding_m: number, trim: number): number {
  const tank = tanks[tankKey]
  if (!tank) return 0

  const table = tank.table
  if (!table || table.length === 0) return 0

  const minSounding = table[0][0]
  const maxSounding = table[table.length - 1][0]
  const s = clamp(sounding_m, minSounding, maxSounding)
  const t = clamp(trim, TRIM_COLS[0], TRIM_COLS[TRIM_COLS.length - 1])

  // Find bounding sounding rows
  let rLow = 0
  for (let i = 0; i < table.length - 1; i++) {
    if (table[i][0] <= s && s <= table[i + 1][0]) {
      rLow = i
      break
    }
    if (i === table.length - 2) rLow = i
  }
  const rHigh = Math.min(rLow + 1, table.length - 1)

  // Find bounding trim columns (table column index = trim index + 1)
  let cLow = 0
  for (let j = 0; j < TRIM_COLS.length - 1; j++) {
    if (TRIM_COLS[j] <= t && t <= TRIM_COLS[j + 1]) {
      cLow = j
      break
    }
    if (j === TRIM_COLS.length - 2) cLow = j
  }
  const cHigh = Math.min(cLow + 1, TRIM_COLS.length - 1)

  const s0 = table[rLow][0]
  const s1 = table[rHigh][0]
  const t0 = TRIM_COLS[cLow]
  const t1 = TRIM_COLS[cHigh]

  // Values at four corners (column offset by 1 because col 0 = sounding)
  const v00 = table[rLow][cLow + 1]
  const v01 = table[rLow][cHigh + 1]
  const v10 = table[rHigh][cLow + 1]
  const v11 = table[rHigh][cHigh + 1]

  // Interpolation weights
  const ds = s1 > s0 ? (s - s0) / (s1 - s0) : 0
  const dt = t1 > t0 ? (t - t0) / (t1 - t0) : 0

  const volume =
    v00 * (1 - ds) * (1 - dt) +
    v01 * (1 - ds) * dt +
    v10 * ds * (1 - dt) +
    v11 * ds * dt

  return Math.max(0, volume)
}

/**
 * Reverse lookup: given volume (m³) and trim, find sounding (m)
 */
export function getSounding(tankKey: string, volume_m3: number, trim: number): number {
  const tank = tanks[tankKey]
  if (!tank) return 0

  const table = tank.table
  if (!table || table.length === 0) return 0

  const t = clamp(trim, TRIM_COLS[0], TRIM_COLS[TRIM_COLS.length - 1])

  // Find bounding trim columns
  let cLow = 0
  for (let j = 0; j < TRIM_COLS.length - 1; j++) {
    if (TRIM_COLS[j] <= t && t <= TRIM_COLS[j + 1]) {
      cLow = j
      break
    }
    if (j === TRIM_COLS.length - 2) cLow = j
  }
  const cHigh = Math.min(cLow + 1, TRIM_COLS.length - 1)
  const dt = TRIM_COLS[cHigh] > TRIM_COLS[cLow]
    ? (t - TRIM_COLS[cLow]) / (TRIM_COLS[cHigh] - TRIM_COLS[cLow])
    : 0

  // Build a virtual volume-vs-sounding array interpolated at trim t
  const vols = table.map(row => {
    const v0 = row[cLow + 1]
    const v1 = row[cHigh + 1]
    return v0 + dt * (v1 - v0)
  })

  const clampedVol = clamp(volume_m3, vols[0], vols[vols.length - 1])

  // Find bounding rows
  let rLow = 0
  for (let i = 0; i < vols.length - 1; i++) {
    if (vols[i] <= clampedVol && clampedVol <= vols[i + 1]) {
      rLow = i
      break
    }
    if (i === vols.length - 2) rLow = i
  }
  const rHigh = Math.min(rLow + 1, vols.length - 1)

  const vol0 = vols[rLow]
  const vol1 = vols[rHigh]
  const s0 = table[rLow][0]
  const s1 = table[rHigh][0]

  const ds = vol1 > vol0 ? (clampedVol - vol0) / (vol1 - vol0) : 0
  return s0 + ds * (s1 - s0)
}

export function getTankMeta(tankKey: string) {
  return tanks[tankKey] ?? null
}

export function getAllTanks() {
  return Object.entries(tanks).map(([key, t]) => ({
    key,
    tankName: t.tankName,
    category: t.category,
    maxCapacity: t.maxCapacity,
  }))
}

export const CATEGORY_DENSITY: Record<string, number> = {
  'Diesel Oil': 0.863,
  'Lub. Oil': 0.900,
  'Bilge/Sludge': 1.000,
}
