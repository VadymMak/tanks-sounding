import config from '../vessel.config.json'

/**
 * Single source of truth for everything vessel-specific.
 *
 * Swapping the app to another vessel should be two data changes and no code
 * changes: edit vessel.config.json, and drop in that vessel's sounding_data.json.
 */
export interface VesselConfig {
  vesselName: string
  vesselType: string
  hullNo: string
  imo: string
  bunkerCategories: string[]
  soundingDataFile: string
  databaseFile: string
  fuelGrades: string[]
  fillCapPct: number
  warnPct: number
  errorPct: number
  usGallonsPerLitre: number
}

export const VESSEL: VesselConfig = config as VesselConfig

export const VESSEL_NAME = VESSEL.vesselName
export const FUEL_GRADES = VESSEL.fuelGrades

/** Categories that bunker IN / OUT operate on. */
export const BUNKER_CATEGORIES = VESSEL.bunkerCategories

/** Target cap for bunker auto-distribution — a goal, not a warning. */
export const FILL_CAP_PCT = VESSEL.fillCapPct
/** Amber above this. */
export const WARN_PCT = VESSEL.warnPct
/** Red above this. */
export const ERROR_PCT = VESSEL.errorPct

/**
 * MT -> US gallons, via density.
 * MT -> m3 (divide by density) -> litres (x1000) -> US gal (x0.264172)
 */
export function mtToUsGal(mt: number, density: number): number {
  if (!mt || !density) return 0
  return (mt * 1000 / density) * VESSEL.usGallonsPerLitre
}

/** US gallons -> MT, the inverse of mtToUsGal. */
export function usGalToMt(usGal: number, density: number): number {
  if (!usGal || !density) return 0
  return (usGal / VESSEL.usGallonsPerLitre / 1000) * density
}
