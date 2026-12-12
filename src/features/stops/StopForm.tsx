import { useId, useRef, useState, type FormEvent } from 'react'
import type { Mode, Place, Stop, StopStatus, Trip } from '../../lib/types'
import { useCosts, useMembers, useRates, useRemove, useSave, useStops, useTrips } from '../../lib/queries'
import { newId } from '../../lib/id'
import { nextPosition } from '../../lib/schedule'
import { hasPoint } from '../../lib/walk'
import { StatusWords, STOP_WORDS, NOTE_WORDS } from '../../components/StatusWords'
import { Pick } from '../../components/Pick'
import { Icon } from '../../components/Icon'
import { FormFooter, useSubmit } from '../../components/FormFooter'
import { draftKey, useDraft } from '../../lib/drafts'
import { PlaceField } from './PlaceField'
import { NamePlace } from './NamePlace'
import { checkCost, costDraft, CostFields, costValues, PaymentChoice, type CostDraft } from './CostFields'
import { stopTitle } from '../plan/stopText'
import { asCategory, expenseCategory } from '../../lib/categories'
import { FilesSection, ticketProblem, uploadTicket } from './FilesSection'
import { CategoryPick } from './CategoryPick'
import { Button } from '../../components/Button'
import { useCanEdit } from '../../lib/offline'
import { flightError, flightNumber, toDraft, useFlightLookup, type Flight } from '../../lib/flight'
import { readTime } from '../../lib/time'
import { kindChange, MODES, modeIcon, modeWord } from '../../lib/lineKind'
import { biasFor } from '../../lib/guess'
import { addDays, dayLabel } from '../../lib/dates'
import { useSettle } from '../itinerary/useSettle'

type Props = { stop: Stop; trip: Trip | undefined; isNew: boolean; locating?: boolean; onDone: (added?: { id: string; day: string | null }) => void }

type Draft = {
  title: string; place: Place | null; day: string; time: string; end_date: string; end_time: string
  mode: Mode | null; origin: Place | null; destination: Place | null; status: StopStatus; ref: string; seat: string; url: string; notes: string
  category: string
  // a looked-up flight; dropped on save once the number no longer matches it
  flight: Flight | null
}

function seed(s: Stop): Draft {
  return {
    title: s.title ?? '', place: s.place, day: s.day ?? '', time: s.time ?? '', end_date: s.end_date ?? '', end_time: s.end_time ?? '',
    mode: s.mode, origin: s.origin, destination: s.destination, status: s.status ?? 'idea',
    ref: s.ref ?? '', seat: s.seat ?? '', url: s.url ?? '', notes: s.notes ?? '', category: s.category ?? '',
    flight: s.flight ?? null,
  }
}

// the search's guess at a category belongs on the stop, not inside the place
function bare(p: Place | null): Place | null {
  if (!p || !('category' in p)) return p
  const { category: _, ...rest } = p
  return rest
}

function toRow(d: Draft, kind: Stop['kind']): Partial<Stop> {
  const end_time = readTime(d.end_time) ?? null
  const base: Partial<Stop> = {
    title: d.title.trim(), day: d.day || null, time: readTime(d.time) ?? null, status: d.status,
    ref: d.ref.trim(), url: d.url.trim(), notes: d.notes,
  }
  // a show or a match has a seat, like a train
  if (kind === 'place') return { ...base, place: bare(d.place), category: d.category || null, end_time, ...(asCategory(d.category) === 'live' ? { seat: (d.seat ?? '').trim() } : {}) }
  if (kind === 'stay') return { ...base, place: bare(d.place), end_date: d.end_date || null, end_time }
  if (kind === 'journey') {
    const flight = d.mode === 'flight' && d.flight && flightNumber(d.title) === flightNumber(d.flight.number) && d.day === d.flight.dep.scheduled.slice(0, 10) ? d.flight : null
    // getting in at an earlier hour than it left, with no arrival day: it arrives the next day
    const time = base.time
    const overnight = !d.end_date && !!d.day && !!time && !!end_time && end_time < time
    const end_date = overnight ? addDays(d.day, 1) : d.end_date || null
    return { ...base, mode: d.mode, origin: bare(d.origin), destination: bare(d.destination), seat: (d.seat ?? '').trim(), end_date, end_time, flight }
  }
  return { ...base, end_time }
}

// picking a found place keeps your words, unless they were only a bit of its name ("pelg")
export function keptName(typed: string, found: string): string {
  const t = typed.trim()
  if (!t) return found
  const short = t.length < found.length && found.toLowerCase().includes(t.toLowerCase())
  return short ? found : t
}

function problemOf(d: Draft, kind: Stop['kind']): string | null {
  if (kind === 'journey') { if (!d.origin && !d.destination) return 'add where it starts or ends' }
  else if (!d.title.trim()) return 'add a name'
  const time = readTime(d.time), end = readTime(d.end_time)
  if (time === undefined) return `add a valid ${kind === 'journey' ? 'depart time' : kind === 'stay' ? 'check-in time' : 'start time'}, like 14:30`
  if (end === undefined) return `add a valid ${kind === 'journey' ? 'arrive time' : kind === 'stay' ? 'check-out time' : 'end time'}, like 14:30`
  if (kind === 'stay' && d.day && d.end_date && d.end_date < d.day) return 'check-out is before check-in'
  if (kind === 'journey' && d.day && d.end_date && (d.end_date < d.day || (d.end_date === d.day && time && end && end < time))) return 'arrive is before depart'
  if ((kind === 'place' || kind === 'note') && end && (!time || end <= time)) return 'end time must be after start time'
  return null
}

export function StopForm({ stop, trip, isNew, locating = false, onDone }: Props) {
  const allStops = useStops().data ?? []
  const trips = useTrips().data ?? []
  const members = useMembers().data ?? []
  const people = members.map((m) => m.user_id).filter((x): x is string => !!x)
  const rates = useRates().data ?? null
  const save = useSave('stops')
  const settleDay = useSettle()
  const saveCost = useSave('costs')
  const removeCost = useRemove('costs')
  const saveFile = useSave('files')
  const costs = useCosts().data
  // seeded once when the sheet opens; a realtime refresh never overwrites what is being typed
  const [linked] = useState(() => costs?.find((c) => c.stop_id === stop.id))
  // a new price keeps one id, so saving again after a failure sends the same cost
  const [costId] = useState(() => linked?.id ?? newId())
  const [initial] = useState(() => seed(stop))
  // a new stop's form is kept as a draft per trip and kind, with its id, until it's saved
  const [form, update, settle, draft] = useDraft<{ id: string; d: Draft; cost: CostDraft }>(
    isNew ? draftKey(stop.trip_id, stop.kind) : null,
    () => ({ id: stop.id, d: initial, cost: costDraft(linked, trip?.currency ?? 'EUR', rates, people) }),
  )
  const { id, d, cost } = form
  const [problem, setProblem] = useState<string | null>(null)
  const { run, saving, failure } = useSubmit()
  const formId = useId()
  const lookupRevision = useRef(0)
  const [candidates, setCandidates] = useState<Flight[] | null>(null)
  const [lookNote, setLookNote] = useState<string | null>(null)
  // tickets picked here go up once the stop is saved, so a new one can have them too
  const [pending, setPending] = useState<File[]>([])
  const [fileNote, setFileNote] = useState<string | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const filesRef = useRef<{ open: () => void }>(null)
  const set = (p: Partial<Draft>) => {
    const changed = (['title', 'day', 'mode'] as const).some((k) => k in p && p[k] !== d[k])
    if (changed) {
      lookupRevision.current++
      setCandidates(null)
      setLookNote(null)
    }
    update((v) => ({ ...v, d: { ...v.d, ...(changed && !('flight' in p) ? { flight: null } : {}), ...p } }))
  }
  const setCost = (c: CostDraft) => update((v) => ({ ...v, cost: c }))
  const near = hasPoint(d.place) ? { lat: d.place.lat!, lng: d.place.lng! } : trip ? biasFor(trip, trips, allStops, d.day || null) : null
  const kind = stop.kind
  const ticketed = kind === 'place' && ['sight', 'live'].includes(asCategory(d.category) ?? '')
  const canEdit = useCanEdit()
  const lookup = useFlightLookup()
  const typedNumber = flightNumber(d.title)
  const date = d.day
  // "clear" empties what was typed, but a journey stays the kind it was picked as (flight stays flight)
  function clearForm() {
    lookupRevision.current++
    setCandidates(null)
    const blank = { id: stop.id, d: initial, cost: costDraft(linked, trip?.currency ?? 'EUR', rates, people) }
    draft.clear(kind === 'journey' ? { ...blank, d: { ...initial, mode: d.mode } } : blank)
  }
  function chooseFlight(f: Flight) {
    setCandidates(null)
    setLookNote(null)
    setProblem(null)
    set({ ...toDraft(f), flight: f })
  }
  async function lookUp() {
    // pressing it says what's missing, rather than a greyed-out button that never explains
    if (!d.title.trim()) return setLookNote('add the flight number')
    if (!typedNumber) return setLookNote("that isn't a flight number")
    if (!date) return setLookNote('add the depart day')
    setLookNote(null)
    setCandidates(null)
    const revision = ++lookupRevision.current
    const f = await lookup.look(typedNumber, date)
    if (revision !== lookupRevision.current) return
    if (typeof f === 'string') setLookNote(flightError(f, typedNumber, date))
    else if (Array.isArray(f)) {
      if (f.length === 1) chooseFlight(f[0])
      else setCandidates(f)
    } else chooseFlight(f)
  }

  function submit(e: FormEvent) {
    e.preventDefault()
    const draft = { ...d }
    if (kind === 'place' && !draft.title.trim() && draft.place) draft.title = draft.place.name
    const p = candidates?.length ? 'choose a departure first' : problemOf(draft, kind) ?? checkCost(cost)
    setProblem(p)
    if (p) return
    settle()
    void run(async () => {
      const row = toRow(draft, kind)
      const day = row.day ?? null
      const moved = isNew || day !== (stop.day ?? null)
      const position = moved ? nextPosition(allStops, stop.trip_id, day, id) : stop.position
      if (isNew) {
        // an idea added from saved stays saved
        await save.mutateAsync({ ...row, id, trip_id: stop.trip_id, kind, position, ...(stop.saved ? { saved: true } : {}) })
      } else {
        const was = toRow(initial, kind) as Record<string, unknown>
        const changed: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(row)) if (JSON.stringify(v) !== JSON.stringify(was[k])) changed[k] = v
        if (moved) changed.position = position
        if (Object.keys(changed).length) await save.mutateAsync({ id, ...changed })
        // a new time or day can move it: the day's order is written down so it stays put later
        if ('time' in changed || 'day' in changed) settleDay({ ...stop, ...row, id, position } as Stop)
      }
      if (isNew && row.time) settleDay({ ...stop, ...row, id, position } as Stop)
      const values = costValues(cost, people)
      if (values) {
        await saveCost.mutateAsync({
          id: costId,
          trip_id: stop.trip_id, stop_id: id, title: stopTitle({ ...stop, ...row, id } as Stop),
          category: linked?.category ?? expenseCategory({ kind, category: stop.category }), date: day, ...values,
        })
      } else if (linked) {
        await removeCost.mutateAsync(linked.id)
      }
      if (ticketed) {
        for (const f of pending) {
          await uploadTicket({ id, trip_id: stop.trip_id }, f, saveFile.mutateAsync)
          setPending((p) => p.filter((x) => x !== f))
        }
      }
      onDone(isNew ? { id, day } : undefined)
    })
  }

  const when = (rows: [string, 'day' | 'end_date' | null, 'time' | 'end_time' | null][]) => (
    <div className="when">
      {rows.map(([label, dk, tk]) => (
        <div key={label} className={`when-row${dk ? '' : ' time-only'}`}>
          <span className="when-label">{label}</span>
          {dk && <Pick type="date" label={label} value={d[dk]} onChange={(v) => set({ [dk]: v } as Partial<Draft>)} min={dk === 'end_date' ? d.day || undefined : undefined}
            around={trip?.start_date} span={trip?.start_date && trip.end_date ? [trip.start_date, trip.end_date] : null} />}
          {tk && <Pick type="time" label={`${label} time`} value={d[tk]} onChange={(v) => set({ [tk]: v } as Partial<Draft>)} />}
        </div>
      ))}
    </div>
  )
  // a line looked for from its pin+ may not be a place at all
  const become = (k: 'journey' | 'note') => void run(async () => { await save.mutateAsync(kindChange(stop, k)); onDone() })
  const notAPlace = locating && !isNew && kind === 'place' ? (
    <p className="place-foot"><span className="muted">not a place?</span>
      <button type="button" className="text-link" disabled={saving} onClick={() => become('journey')}>getting around</button>
      <button type="button" className="text-link" disabled={saving} onClick={() => become('note')}>a note</button>
    </p>
  ) : null
  // a place's or note's day, then its start and end on one row
  const dayAndTime = (
    <div className="when">
      <div className="when-row"><span className="when-label">day</span>
        <Pick type="date" label="day" value={d.day} onChange={(day) => set({ day })} around={trip?.start_date} span={trip?.start_date && trip.end_date ? [trip.start_date, trip.end_date] : null} />
      </div>
      <div className="when-row"><span className="when-label">time</span>
        <span className="time-range">
          <Pick type="time" label="start time" empty="start" value={d.time} onChange={(time) => set({ time })} />
          <span className="muted" aria-hidden="true">–</span>
          <Pick type="time" label="end time" empty="end" value={d.end_time} onChange={(end_time) => set({ end_time })} />
        </span>
      </div>
    </div>
  )
  const named = (label: string) => (
    <NamePlace label={label} name={d.title} place={d.place} near={near} autoFocus={isNew}
      onName={(title) => set({ title })} onPlace={(p) => set(p ? { place: p, title: keptName(d.title, p.name), ...(!d.category && p.category ? { category: p.category } : {}) } : { place: null })}
      onLocation={(p) => set({ place: p, ...(!d.category && p.category ? { category: p.category } : {}) })}
      locating={locating} foot={notAPlace} />
  )
  const link = <label className="field"><span className="label">link</span><input type="url" inputMode="url" value={d.url} onChange={(e) => set({ url: e.target.value })} /></label>
  const notes = <label className="field"><span className="label">notes</span><textarea value={d.notes} onChange={(e) => set({ notes: e.target.value })} /></label>
  const booked = d.status === 'booked'
  const seat = <label className="field"><span className="label">seat</span><input value={d.seat ?? ''} autoCapitalize="characters" autoComplete="off" onChange={(e) => set({ seat: e.target.value })} /></label>
  function pick(list: FileList | null) {
    const files = Array.from(list ?? [])
    const wrong = files.map(ticketProblem).find(Boolean) ?? null
    setFileNote(wrong)
    setPending((p) => [...p, ...files.filter((f) => !ticketProblem(f))])
  }
  // what's attached already, what's picked to go up on save, then "attach a ticket"
  const tickets = ticketed ? (
    <div className="field tickets-field"><span className="label">tickets</span><div className="tickets-list">
      {!isNew && <FilesSection stop={stop} canEdit={canEdit} pickerRef={filesRef} />}
      {pending.length > 0 && <section className="files" aria-label="tickets to attach">
        {pending.map((f, i) => (
          <div key={`${i}-${f.name}`} className="file-row">
            <Icon name="file" size={18} /><span className="file-name">{f.name}</span>
            <button type="button" className="icon-btn" aria-label={`remove ${f.name}`} onClick={() => setPending((p) => p.filter((x) => x !== f))}><Icon name="trash" size={18} /></button>
          </div>
        ))}
      </section>}
      <input ref={picker} type="file" accept="image/*,application/pdf" multiple hidden aria-label="choose tickets" onChange={(e) => { pick(e.target.files); e.target.value = '' }} />
      {fileNote && <p className="warn-line">{fileNote}</p>}
      <button type="button" className="add-location" onClick={() => picker.current?.click()}><Icon name="plus" size={16} /><span>attach a ticket</span></button>
    </div></div>
  ) : null
  const ref = booked || !!d.ref.trim()
    ? <label className="field"><span className="label">booking ref</span><input value={d.ref} autoCapitalize="characters" onChange={(e) => set({ ref: e.target.value })} /></label>
    : null
  // the status as the card says it: [idea] [to book] [booked] (a note: [to do] [done], the pressed one again makes it plain)
  const status = (
    <div className="field status-field"><span className="label">status</span>
      {kind === 'note'
        ? <StatusWords label="status" value={d.status} options={NOTE_WORDS} onPick={(s) => set({ status: d.status === s ? 'idea' : s })} />
        : <StatusWords label="status" value={d.status} options={STOP_WORDS} onPick={(s) => set({ status: s })} />}
    </div>
  )
  const money = <CostFields value={cost} onChange={setCost} members={members} rates={rates}
    payment={<PaymentChoice value={cost} onChange={setCost} members={members} />} />

  return (
    <form id={formId} className="stack page-form" onSubmit={submit} noValidate>
      {trip && <p className="form-context">{trip.name}{d.day ? ` · ${dayLabel(d.day)}` : stop.saved ? ' · saved for later' : ' · no date yet'}</p>}
      {kind === 'stay' && (<>
        {named('name')}
        {when([['check-in', 'day', 'time'], ['check-out', 'end_date', 'end_time']])}
        {status}
        {ref}
        {link}
        {money}
        {notes}
      </>)}
      {kind === 'place' && (<>
        {named('name')}
        <CategoryPick value={d.category} onChange={(category) => set({ category })} />
        {dayAndTime}
        {status}
        {asCategory(d.category) === 'live' && seat}
        {ref}
        {tickets}
        {link}
        {money}
        {notes}
      </>)}
      {kind === 'journey' && (<>
        <div className="field mode-field"><span className="label">how</span>
          <div className="segmented modes" role="group" aria-label="mode">
            {MODES.map((m) => <button key={modeWord(m)} type="button" aria-pressed={d.mode === m} onClick={() => set({ mode: m })}><Icon name={modeIcon(m)} size={20} /><span>{modeWord(m)}</span></button>)}
          </div>
        </div>
        {d.mode === 'flight' && (<>
          <div className="flight-find" role="group" aria-label="flight lookup">
            <label className="field"><span className="label">flight number</span>
              <input value={d.title} autoCapitalize="characters" autoComplete="off" onChange={(e) => { setLookNote(null); set({ title: e.target.value }) }} /></label>
            <div className="field flight-date"><span className="label">depart date</span>
              <Pick type="date" label="depart" value={d.day} onChange={(day) => set({ day })} around={trip?.start_date}
                span={trip?.start_date && trip.end_date ? [trip.start_date, trip.end_date] : null} />
            </div>
            <Button busy={lookup.busy && 'looking up'} disabled={!canEdit} onClick={() => void lookUp()}>look up</Button>
          </div>
          {lookNote && <p className="warn-line" role="status">{lookNote}</p>}
          {candidates && <div className="flight-choices" role="group" aria-label="choose a departure">
            <p className="muted" role="status">{candidates.length} departures · local times</p>
            <ul>{candidates.map((f) => <li key={JSON.stringify([f.dep.iata || f.dep.airport, f.arr.iata || f.arr.airport, f.dep.scheduled, f.arr.scheduled])}>
              <button type="button" className="flight-choice" onClick={() => chooseFlight(f)}>
                <span className="flight-choice-route">{f.dep.iata || f.dep.airport} to {f.arr.iata || f.arr.airport}<Icon name="next" size={18} /></span>
                <span className="muted">{f.dep.airport} to {f.arr.airport}</span>
                <span className="flight-choice-times">depart {dayLabel(f.dep.scheduled.slice(0, 10))} · {f.dep.scheduled.slice(11, 16)}<br />arrive {dayLabel(f.arr.scheduled.slice(0, 10))} · {f.arr.scheduled.slice(11, 16)}</span>
              </button>
            </li>)}</ul>
          </div>}
        </>)}
        <div className="route">
          <PlaceField id={`from-${id}`} label="from" value={d.origin} near={near} onChange={(p) => set({ origin: p })} />
          <PlaceField id={`to-${id}`} label="to" value={d.destination} near={near} onChange={(p) => set({ destination: p })} />
        </div>
        {when([['depart', d.mode === 'flight' ? null : 'day', 'time'], ['arrive', 'end_date', 'end_time']])}
        {status}
        {d.mode !== 'flight' && <label className="field"><span className="label">carrier / number</span><input value={d.title} onChange={(e) => set({ title: e.target.value })} /></label>}
        {seat}
        {ref}
        {link}
        {money}
        {notes}
      </>)}
      {kind === 'note' && (<>
        <input className="title-input" aria-label="title" placeholder="title" value={d.title} onChange={(e) => set({ title: e.target.value })} autoFocus={isNew} />
        <textarea className="note-text" aria-label="notes" placeholder="notes" value={d.notes} onChange={(e) => set({ notes: e.target.value })} />
        {dayAndTime}
        {status}
        {link}
      </>)}
      <FormFooter form={formId} problem={problem ?? failure} saving={saving} failed={!!failure}
        onClear={draft.dirty ? () => { clearForm(); setProblem(null); setLookNote(null) } : undefined} />
    </form>
  )
}
