// where each trip was opened from, so its back goes there (the month, travels, the trip you were reading)
// rather than always up to its parent. each step is the history entry you left from (react router's idx),
// kept for the tab's session so a reload keeps it. a trip with no step (a pasted link, a fresh start) goes up.
export type Step = {
  idx: number // the history entry left from
  trip: string // the trip opened
  label: string // what back says: "june 2027", "travels", "euro summer"
  to: string // that entry's address, for the link's href
  flag?: string | null // a trip's flag, beside its name
  y?: number // how far down the page was
}

const KEY = 'planner.trail'

export function readTrail(): Step[] {
  try {
    const v = JSON.parse(sessionStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((s) => s && typeof s.idx === 'number' && typeof s.trip === 'string') : []
  } catch { return [] }
}

const write = (steps: Step[]) => { try { sessionStorage.setItem(KEY, JSON.stringify(steps.slice(-40))) } catch { /* private mode */ } }

// the history entry we're on; null outside a real browser history (tests' memory router)
export function historyIdx(): number | null {
  const idx = (window.history.state as { idx?: unknown } | null)?.idx
  return typeof idx === 'number' ? idx : null
}

// about to open a trip from entry idx: whatever was ahead of it is gone from history, so from the trail too
export function leaveFor(trip: string, from: Omit<Step, 'idx' | 'trip'>, idx: number): void {
  write([...readTrail().filter((s) => s.idx < idx), { ...from, idx, trip }])
}

// how this visit to a trip began: the latest step into it from an earlier entry
export function originOf(trip: string, idx: number): Step | null {
  return readTrail().filter((s) => s.idx < idx && s.trip === trip).at(-1) ?? null
}
