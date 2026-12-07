import { useMemo, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { DayOff, Trip } from '../../lib/types'
import { innermostDay, openingMonth, shiftMonth, tripSpan, type Span } from '../../lib/calendar'
import { MonthCalendar } from '../../components/MonthCalendar'
import { ancestors } from '../../lib/countries'
import { busyIn, holidaysIn, offOn, pickDays, type Picked } from '../../lib/daysOff'
import { useCanEdit } from '../../lib/offline'
import { MarkLine, MarkPrompt } from './MarkLine'
import { fmtDay } from '../../lib/dates'
import { TrailFrom, useOpenTrip } from '../trip/trail'

const spans = (ts: Trip[]) => ts.map(tripSpan).filter((x): x is Span => !!x)

// the month at a glance: each day wears its innermost trip's colour, so a side trip takes over its days from its parent.
// it stops one level down: a side trip's own side trips wear the side trip's colour (shanice, 2 dec 2026: messy otherwise),
// though tapping one of their days still opens them.
// opens on this month while a trip is on, else the month the soonest one starts. a day with a trip opens that day in it
const none = () => [] as string[]

type Props = {
  trips: Trip[]; flagsOf?: (t: Trip) => string[]; today: string; holiday?: (d: string) => string | null; aside?: (month: string) => ReactNode
  // your own holidays: the amber rule on the month like public ones; days you can't travel are struck through.
  // "add a holiday" adds either
  daysOff?: DayOff[]
}

export function Calendar({ trips, flagsOf = none, today, holiday, aside, daysOff = [] }: Props) {
  // the month shown is copied into the address, so coming back from a trip lands on it again
  const [params, setParams] = useSearchParams()
  const [month, setShown] = useState(() => {
    const asked = params.get('month')
    return asked && /^\d{4}-\d{2}$/.test(asked) ? asked : openingMonth(trips, today)
  })
  const setMonth = (next: string) => {
    setShown(next)
    setParams((p) => { const n = new URLSearchParams(p); n.set('month', next); return n }, { replace: true })
  }
  // a first trip added while home is open gives the calendar a month
  const m = month ?? openingMonth(trips, today)
  const all = useMemo(() => spans(trips), [trips])
  const depth = (s: Span) => (s.trip ? ancestors(s.trip.id, trips).length : 0)
  // a trip opened from the month or beside it goes back to it
  const from = { label: m ? fmtDay(`${m}-01`, { month: 'long', year: 'numeric' }).toLowerCase() : 'all trips' }
  const open = useOpenTrip(from)
  const shown = useMemo(() => all.filter((s) => depth(s) <= 1), [all, trips])
  const owner = (d: string) => innermostDay(d, all, depth)?.trip
  // every stretch of a trip's colour on the month starts with that trip's flag
  const flag = (s: Span) => (s.trip ? flagsOf(s.trip)[0] ?? null : null)
  const canEdit = useCanEdit()
  // marking your own holiday: taps pick the first and last day instead of opening trips
  const [marking, setMarking] = useState(false)
  const [picked, setPicked] = useState<Picked>(null)
  const stopMarking = () => { setMarking(false); setPicked(null) }
  const free = useMemo(() => holidaysIn(daysOff), [daysOff])
  const busy = useMemo(() => busyIn(daysOff), [daysOff])
  const off = (d: string) => offOn(free, d)?.name.toLowerCase() ?? null
  const struck = (d: string) => offOn(busy, d)?.name.toLowerCase() ?? null
  if (!m) return null
  // the month on the left; beside it, whatever home shows for that month
  return (
    <TrailFrom value={from}>
    <div className="home-month">
      <div className="home-cal">
        <MonthCalendar month={m} onPrev={() => setMonth(shiftMonth(m, -1))} onNext={() => setMonth(shiftMonth(m, 1))}
          today={today} ribbon={(d) => innermostDay(d, shown, depth)} flag={flag} holiday={holiday} off={off} busy={struck} picked={marking ? picked : null}
          tools={<button type="button" className="cal-mark" aria-pressed={marking} disabled={!canEdit && !marking}
            onClick={() => (marking ? stopMarking() : setMarking(true))}>add a holiday</button>}
          canPick={(d) => marking || !!owner(d)}
          onDay={(d) => {
            if (marking) { setPicked((p) => pickDays(p, d)); return }
            const t = owner(d)
            if (t) open(`/trip/${t.id}?day=${d}`)
          }} />
        {marking && (picked?.[1]
          ? <MarkLine key={`${picked[0]}-${picked[1]}`} from={picked[0]} to={picked[1]} onDone={stopMarking} />
          : <MarkPrompt first={picked?.[0] ?? null} onDone={stopMarking} />)}
      </div>
      {aside?.(m)}
    </div>
    </TrailFrom>
  )
}
