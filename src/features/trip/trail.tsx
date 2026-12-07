import { createContext, useContext, type MouseEvent, type ReactNode } from 'react'
import { Link, useLocation, useNavigate, type LinkProps, type NavigateOptions } from 'react-router-dom'
import { historyIdx, leaveFor, originOf, readTrail } from '../../lib/trail'

// what the page you're on is called when a trip's back leads to it, and (on a trip) the address worth coming back to:
// the day being read is only in the address once it's written there
export type From = { label: string; flag?: string | null; here?: () => string | null }
const FromCtx = createContext<From>({ label: 'all trips' })

export function TrailFrom({ value, children }: { value: From; children: ReactNode }) {
  return <FromCtx.Provider value={value}>{children}</FromCtx.Provider>
}

const tripIn = (path: string) => {
  const m = /^\/trip\/([^/?#]+)/.exec(path)
  return m ? decodeURIComponent(m[1]) : null
}
// the router's address, from the hash
const current = () => window.location.hash.replace(/^#/, '') || '/'

function record(to: string, from: From) {
  const trip = tripIn(to)
  if (!trip) return
  let idx = historyIdx()
  // an address typed over the open app comes without the router's number: it gets one, counted from the tab's history,
  // and the router's next step counts on from it
  if (idx == null) {
    idx = window.history.length - 1
    window.history.replaceState({ ...(window.history.state ?? {}), idx }, '')
  }
  let at = current()
  if (tripIn(at) === trip) return
  // the address to come back to, written into this entry without the page noticing
  const here = from.here?.()
  if (here && here !== at) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}#${here}`)
    at = here
  }
  leaveFor(trip, { label: from.label, flag: from.flag ?? null, to: at, y: Math.round(window.scrollY) }, idx)
}

// opens a trip, remembering where from
export function useOpenTrip(own?: From) {
  const around = useContext(FromCtx)
  const from = own ?? around
  const navigate = useNavigate()
  return (to: string, opts?: NavigateOptions) => { record(to, from); navigate(to, opts) }
}

export function TripLink({ to, onClick, ...rest }: Omit<LinkProps, 'to'> & { to: string }) {
  const from = useContext(FromCtx)
  return <Link to={to} {...rest} onClick={(e) => {
    onClick?.(e)
    // a new tab or window keeps nothing
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
    record(to, from)
  }} />
}

export type Back = { to: string; label: string; flag?: string | null; onClick?: (e: MouseEvent) => void }

// a trip's back: to wherever it was opened from; without that (a pasted link, a fresh start) up a level
export function useBack(tripId: string, up: { to: string; label: string; flag?: string | null }): Back {
  useLocation() // asks again on every move
  const navigate = useNavigate()
  const idx = historyIdx()
  const step = idx == null ? null : originOf(tripId, idx)
  if (!step || idx == null) return { ...up, onClick: undefined }
  return {
    to: step.to, label: step.label, flag: step.flag ?? null,
    onClick: (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      e.preventDefault()
      navigate(step.idx - idx)
    },
  }
}

// how far down this entry was when a trip was opened from it
export function leftAt(): number | null {
  const idx = historyIdx()
  if (idx == null) return null
  return readTrail().filter((s) => s.idx === idx).at(-1)?.y ?? null
}
