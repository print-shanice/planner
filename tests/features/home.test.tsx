import { render, screen, within, fireEvent, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { trip, stop, place } from '../factories'
import type { Trip, Stop } from '../../src/lib/types'

const db = vi.hoisted(() => ({
  tripsQ: null as null | Record<string, unknown>,
  trips: [] as unknown[],
  stops: [] as unknown[],
  links: [] as unknown[],
  members: [] as unknown[],
  reviews: [] as unknown[],
  daysOff: [] as unknown[],
  packing: [] as unknown[],
  globe: null as null | { pins: { code: string }[]; routes?: { line: [number, number][]; mode: string | null }[]; focus?: { code: string; n: number } | null },
  save: vi.fn((r: unknown) => Promise.resolve(r)),
  remove: vi.fn(() => Promise.resolve()),
}))
vi.mock('../../src/lib/queries', () => ({
  useTrips: () => db.tripsQ ?? ({ data: db.trips, isLoading: false }),
  useStops: () => ({ data: db.stops, isLoading: false }),
  useLinks: () => ({ data: db.links }),
  useMembers: () => ({ data: db.members }),
  useReviews: () => ({ data: db.reviews }),
  useDaysOff: () => ({ data: db.daysOff }),
  usePacking: () => ({ data: db.packing }),
  useRates: () => ({ data: null }),
  useSave: () => ({ mutateAsync: db.save, mutate: db.save, isPending: false }),
  useRemove: () => ({ mutateAsync: db.remove, isPending: false }),
}))
const env = vi.hoisted(() => ({ online: true, signOut: vi.fn(), forget: vi.fn() }))
vi.mock('../../src/lib/offline', () => ({ useCanEdit: () => true, useOnline: () => env.online, forgetDevice: env.forget }))
const keyApi = vi.hoisted(() => ({ has: vi.fn(), make: vi.fn() }))
vi.mock('../../src/lib/saveKey', () => ({ hasSaveKey: keyApi.has, newSaveKey: keyApi.make }))
vi.mock('../../src/lib/knownCities', async (orig) => {
  const real = await orig<typeof import('../../src/lib/knownCities')>()
  const known = real.knownCities([['rovaniemi', 25.72, 66.5, 0], ['paris', 2.33, 48.87, 1]])
  return { ...real, useKnownCities: () => known }
})
vi.mock('../../src/lib/auth', () => ({ useAuth: () => ({ status: 'signed-in', email: 'shanice@x.com', userId: 'u1', signOut: env.signOut }) }))
vi.mock('../../src/features/home/Globe', () => ({
  Globe: (p: { onCountry: (c: string) => void; pins: { code: string }[]; routes?: { line: [number, number][]; mode: string | null }[]; focus?: { code: string; n: number } | null }) => {
    db.globe = p
    return <button onClick={() => p.onCountry('FI')}>globe</button>
  },
}))

import { HomePage } from '../../src/features/home/HomePage'
import { TripForm } from '../../src/features/home/TripForm'
import { ToastProvider } from '../../src/components/Toast'
import { colourVar } from '../../src/lib/colors'
import { choose } from '../choose'

function Where() {
  const l = useLocation()
  return <output data-testid="loc">{l.pathname + l.search}</output>
}

function show(path = '/') {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/trip/:id" element={<><p>opened trip</p><Where /></>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-11-05T10:00:00'))
  localStorage.clear()
  db.trips = []; db.stops = []; db.links = []; db.reviews = []; db.daysOff = []; db.packing = []; db.save.mockClear(); db.remove.mockClear()
  db.globe = null; env.online = true
  keyApi.has.mockReset().mockResolvedValue(false); keyApi.make.mockReset().mockResolvedValue('a1'.repeat(32))
  db.members = []; env.signOut.mockReset().mockResolvedValue(undefined); env.forget.mockReset().mockResolvedValue(undefined)
})
afterEach(() => vi.useRealTimers())

function europe() {
  const ex = trip({ id: 'ex', name: 'europe exchange 2027', start_date: '2027-01-28', end_date: '2027-07-13' })
  const lap = trip({ id: 'lap', parent_id: 'ex', name: 'lapland', start_date: '2027-02-07', end_date: '2027-02-11', color: 1 })
  const par = trip({ id: 'par', parent_id: 'ex', name: 'paris', start_date: '2027-03-05', end_date: '2027-03-08', color: 2 })
  const sum = trip({ id: 'sum', name: 'summer', start_date: '2027-06-01', end_date: '2027-06-10' })
  return [sum, lap, ex, par] as Trip[]
}


it('home has one +, which adds a trip or saves a link', async () => {
  db.trips = europe()
  show()
  expect(screen.getAllByRole('button', { name: 'add' })).toHaveLength(1)
  await userEvent.click(screen.getByRole('button', { name: 'add' }))
  const menu = screen.getByRole('dialog', { name: 'add' })
  expect(within(menu).getAllByRole('button').map((b) => b.textContent).filter((t) => t !== '')).toEqual(['trip', 'link'])
})

// the totals are what has happened: once every trip is over they all count
const lived = () => {
  vi.setSystemTime(new Date('2027-07-20T10:00:00'))
  db.trips = europe()
  db.stops = [
    stop({ trip_id: 'lap', day: '2027-02-08', place: place({ name: 'arktikum', city: 'rovaniemi', country: 'FI', lat: 66.51, lng: 25.72 }) }),
    stop({ trip_id: 'par', day: '2027-03-06', place: place({ name: 'louvre', city: 'paris', country: 'FR', lat: 48.86, lng: 2.34 }) }),
    // a town on an address isn't a city
    stop({ trip_id: 'par', day: '2027-03-07', place: place({ name: 'château', city: 'versailles', country: 'FR', lat: 48.8, lng: 2.12 }) }),
  ] as Stop[]
}

it('totals count countries, cities and trips', () => {
  lived()
  show('/?view=travels')
  const totals = screen.getByTestId('totals')
  expect(totals).toHaveTextContent(/2\s*countries/)
  expect(totals).toHaveTextContent(/2\s*cities/)
  expect(totals).toHaveTextContent(/4\s*trips/)
})

it('totals leave out what has not happened yet', () => {
  lived()
  // before lapland: nothing has been visited, and only the exchange itself has started
  vi.setSystemTime(new Date('2027-02-01T10:00:00'))
  show('/?view=travels')
  const totals = screen.getByTestId('totals')
  expect(totals).toHaveTextContent(/0\s*countries/)
  expect(totals).toHaveTextContent(/0\s*cities/)
  expect(totals).toHaveTextContent(/1\s*trips/)
})

it('trip form saves dates and currency', async () => {
  show()
  await userEvent.click(screen.getByRole('button', { name: 'add' }))
  await userEvent.click(screen.getByRole('button', { name: 'trip' }))
  const dialog = screen.getByRole('dialog', { name: 'new trip' })
  await userEvent.type(within(dialog).getByLabelText('name'), 'lapland')
  fireEvent.change(within(dialog).getByLabelText('starts'), { target: { value: '2027-02-07' } })
  fireEvent.change(within(dialog).getByLabelText('ends'), { target: { value: '2027-02-11' } })
  await userEvent.click(within(dialog).getByRole('button', { name: /budget, notes/ }))
  await choose(within(dialog).getByRole('button', { name: 'currency' }), 'SGD')
  await userEvent.click(within(dialog).getByRole('button', { name: 'save' }))
  expect(db.save).toHaveBeenCalledWith(expect.objectContaining({
    name: 'lapland', start_date: '2027-02-07', end_date: '2027-02-11', currency: 'SGD', parent_id: null,
  }))
})

it('trip form refuses an end before the start', async () => {
  show()
  await userEvent.click(screen.getByRole('button', { name: 'add' }))
  await userEvent.click(screen.getByRole('button', { name: 'trip' }))
  const dialog = screen.getByRole('dialog', { name: 'new trip' })
  await userEvent.type(within(dialog).getByLabelText('name'), 'x')
  fireEvent.change(within(dialog).getByLabelText('starts'), { target: { value: '2027-02-11' } })
  fireEvent.change(within(dialog).getByLabelText('ends'), { target: { value: '2027-02-07' } })
  await userEvent.click(within(dialog).getByRole('button', { name: 'save' }))
  expect(db.save).not.toHaveBeenCalled()
  expect(within(dialog).getByText('ends before it starts')).toBeInTheDocument()
})

it('delete is blocked while side trips exist', () => {
  db.trips = europe()
  render(<MemoryRouter><TripForm trip={db.trips[2] as Trip} onDone={() => {}} /></MemoryRouter>)
  expect(screen.getByText('move or delete its side trips first')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'delete trip' })).toBeDisabled()
})

it('deleting a trip leaves it at once, with undo; the delete only goes once the toast does', async () => {
  db.trips = europe()
  db.remove.mockClear()
  const gone = vi.fn()
  const paris = db.trips.find((t) => (t as Trip).id === 'par') as Trip
  render(<MemoryRouter><ToastProvider><TripForm trip={paris} onDone={() => {}} onDeleted={gone} /></ToastProvider></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'delete trip' }))
  await userEvent.click(screen.getByRole('button', { name: 'tap again to delete' }))
  expect(gone).toHaveBeenCalledTimes(1)
  expect(db.remove).not.toHaveBeenCalled()
  expect(screen.getByRole('status')).toHaveTextContent('removed paris')
  await userEvent.click(screen.getByRole('button', { name: 'undo' }))
  expect(db.remove).not.toHaveBeenCalled()
})

it('a deleted trip is really deleted when its toast ends', async () => {
  db.trips = europe()
  db.remove.mockClear()
  const paris = db.trips.find((t) => (t as Trip).id === 'par') as Trip
  render(<MemoryRouter><ToastProvider><TripForm trip={paris} onDone={() => {}} onDeleted={() => {}} /></ToastProvider></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'delete trip' }))
  await userEvent.click(screen.getByRole('button', { name: 'tap again to delete' }))
  fireEvent(window, new Event('pagehide'))
  await waitFor(() => expect(db.remove).toHaveBeenCalledWith('par'))
})

it('part of excludes the trip itself and its side trips', () => {
  db.trips = europe()
  render(<MemoryRouter><TripForm trip={db.trips[2] as Trip} onDone={() => {}} /></MemoryRouter>)
  fireEvent.click(screen.getByRole('button', { name: 'part of', hidden: true }))
  const opts = screen.getAllByRole('option', { hidden: true }).map((o) => o.textContent)
  expect(opts).toEqual(['none', 'summer'])
})

it('choosing a country with two trips opens a chooser', async () => {
  db.trips = europe()
  db.stops = [
    stop({ trip_id: 'lap', place: place({ country: 'FI' }) }),
    stop({ trip_id: 'sum', place: place({ country: 'FI' }) }),
  ] as Stop[]
  show('/?view=travels')
  await userEvent.click(await screen.findByRole('button', { name: 'globe' }))
  const sheet = screen.getByRole('dialog', { name: /finland/i })
  expect(within(sheet).getByText('lapland')).toBeInTheDocument()
  expect(within(sheet).getByText('summer')).toBeInTheDocument()
})

it('choosing a country with one trip opens it', async () => {
  db.trips = europe()
  db.stops = [stop({ trip_id: 'lap', place: place({ country: 'FI' }) })] as Stop[]
  show('/?view=travels')
  await userEvent.click(await screen.findByRole('button', { name: 'globe' }))
  expect(screen.getByText('opened trip')).toBeInTheDocument()
})

it('a link in the inbox goes to a trip from its own row', async () => {
  db.trips = europe()
  db.links = [{ id: 'l1', trip_id: null, url: 'https://www.instagram.com/reel/Cx1/', title: 'cafe reel', note: '' }]
  show('/?view=inbox')
  await userEvent.click(screen.getByRole('button', { name: 'move cafe reel to a trip' }))
  const list = screen.getByRole('listbox', { name: 'move cafe reel to a trip' })
  expect(within(list).getAllByRole('option').map((o) => [o.textContent, o.getAttribute('data-depth')])).toEqual([
    ['new trip', '0'], ['europe exchange 2027', '0'], ['lapland', '1'], ['paris', '1'], ['summer', '0'],
  ])
  await userEvent.click(within(list).getByRole('option', { name: 'paris' }))
  expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'l1', trip_id: 'par' }))
})

it('"to a trip" lists what is coming first, then past trips newest first', async () => {
  db.trips = [trip({ id: 'b', name: 'bali', start_date: '2025-06-01', end_date: '2025-06-09' }), trip({ id: 'c', name: 'crete', start_date: '2026-05-01', end_date: '2026-05-04' }), ...europe()]
  db.links = [{ id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '' }]
  show('/?view=inbox')
  await userEvent.click(screen.getByRole('button', { name: 'move a to a trip' }))
  expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['new trip', 'europe exchange 2027', 'lapland', 'paris', 'summer', 'crete', 'bali'])
})

it('"new trip" in an inbox link\'s menu makes a trip, then files the link in it', async () => {
  db.trips = europe()
  db.links = [{ id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '' }]
  db.save.mockClear()
  show('/?view=inbox')
  await userEvent.click(screen.getByRole('button', { name: 'move a to a trip' }))
  await userEvent.click(screen.getByRole('option', { name: 'new trip' }))
  expect(db.save).not.toHaveBeenCalled()
  await userEvent.type(screen.getByRole('textbox', { name: 'name' }), 'Lisbon')
  await userEvent.click(screen.getByRole('button', { name: 'save' }))
  await waitFor(() => expect(db.save).toHaveBeenCalledTimes(2))
  const [made, moved] = db.save.mock.calls.map((c) => c[0] as Record<string, unknown>)
  expect(made).toMatchObject({ name: 'Lisbon', parent_id: null })
  expect(moved).toEqual({ id: 'l1', trip_id: made.id })
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'name' })).toBeNull())
})

it('closing the new trip form leaves the link in the inbox', async () => {
  db.trips = europe()
  db.links = [{ id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '' }]
  db.save.mockClear()
  show('/?view=inbox')
  await userEvent.click(screen.getByRole('button', { name: 'move a to a trip' }))
  await userEvent.click(screen.getByRole('option', { name: 'new trip' }))
  await userEvent.keyboard('{Escape}')
  await waitFor(() => expect(screen.queryByRole('textbox', { name: 'name' })).toBeNull())
  expect(db.save).not.toHaveBeenCalled()
})

it('an inbox link is named by your note, with the site\'s own icon', () => {
  db.links = [{ id: 'l1', trip_id: null, url: 'https://www.instagram.com/reel/Cx1/', title: 'instagram', note: 'rooftop bar' }]
  show('/?view=inbox')
  const row = screen.getByRole('link', { name: /rooftop bar/ })
  expect(row).toHaveTextContent('instagram.com')
  expect(row).not.toHaveTextContent('instagram.com · rooftop bar')
  expect(row.querySelector('img.site-icon')).toHaveAttribute('src', 'https://www.google.com/s2/favicons?domain=instagram.com&sz=64')
})

it('a long swipe either way removes an inbox link, without opening it', () => {
  db.links = [
    { id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '' },
    { id: 'l2', trip_id: null, url: 'https://example.com/b', title: 'b', note: '' },
  ]
  db.remove.mockClear()
  show('/?view=inbox')
  for (const [id, to] of [['l1', 400], ['l2', 100]] as const) {
    const row = screen.getByRole('link', { name: id === 'l1' ? /^a/ : /^b/ }).closest('li') as HTMLElement
    fireEvent.pointerDown(row, { clientX: 250, pointerId: 1 })
    fireEvent.pointerMove(row, { clientX: to, pointerId: 1 })
    fireEvent.pointerUp(row, { clientX: to, pointerId: 1 })
    const opened = fireEvent.click(screen.getByRole('link', { name: id === 'l1' ? /^a/ : /^b/ }))
    expect(opened).toBe(false)
  }
  return waitFor(() => expect(db.remove.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['l1', 'l2']))
})

it('a short swipe on an inbox link does nothing', () => {
  db.links = [{ id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '' }]
  db.remove.mockClear()
  show('/?view=inbox')
  const row = screen.getByRole('link', { name: /^a/ }).closest('li') as HTMLElement
  fireEvent.pointerDown(row, { clientX: 250, pointerId: 1 })
  fireEvent.pointerUp(row, { clientX: 290, pointerId: 1 })
  expect(db.remove).not.toHaveBeenCalled()
})

it('the globe gets a pin for each country with a located place', async () => {
  db.trips = europe()
  db.stops = [stop({ trip_id: 'lap', place: place({ country: 'FI', lat: 66.5, lng: 25.7 }) })] as Stop[]
  show('/?view=travels')
  await screen.findByRole('button', { name: 'globe' })
  expect(db.globe!.pins.map((p) => p.code)).toEqual(['FI'])
})

it('offline shows the inline pill in the header', () => {
  env.online = false
  show()
  const pill = screen.getByRole('status')
  expect(pill).toHaveTextContent('offline')
  expect(pill).not.toHaveClass('offline-badge')
})

it('account shows who is signed in, and signing out forgets this device', async () => {
  db.members = [{ email: 'Shanice@x.com', user_id: 'u1', name: 'Shanice', color: 0 }]
  show()
  await userEvent.click(screen.getByRole('button', { name: 'account' }))
  const sheet = screen.getByRole('dialog', { name: 'account' })
  expect(within(sheet).getByText('Shanice')).toBeInTheDocument()
  expect(within(sheet).getByText('shanice@x.com')).toBeInTheDocument()
  await userEvent.click(within(sheet).getByRole('button', { name: 'sign out' }))
  expect(env.signOut).toHaveBeenCalledTimes(1)
  await waitFor(() => expect(env.forget).toHaveBeenCalledWith(expect.any(QueryClient)))
})

it('account makes a save key for the share sheet, shows it once and copies it', async () => {
  const write = vi.fn(() => Promise.resolve())
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: write }, configurable: true })
  show()
  await userEvent.click(screen.getByRole('button', { name: 'account' }))
  const sheet = screen.getByRole('dialog', { name: 'account' })
  expect(within(sheet).queryByText('share sheet')).toBeNull()
  await userEvent.click(await within(sheet).findByRole('button', { name: 'make a save key' }))
  expect(keyApi.make).toHaveBeenCalledTimes(1)
  expect(await within(sheet).findByText('a1'.repeat(32))).toHaveClass('keep-case')
  await userEvent.click(within(sheet).getByRole('button', { name: 'copy save key' }))
  expect(write).toHaveBeenCalledWith('a1'.repeat(32))
})

it('replacing a save key takes two taps', async () => {
  keyApi.has.mockResolvedValue(true)
  show()
  await userEvent.click(screen.getByRole('button', { name: 'account' }))
  const sheet = screen.getByRole('dialog', { name: 'account' })
  await userEvent.click(await within(sheet).findByRole('button', { name: 'new save key' }))
  expect(keyApi.make).not.toHaveBeenCalled()
  await userEvent.click(within(sheet).getByRole('button', { name: 'tap again · the old key stops working' }))
  expect(keyApi.make).toHaveBeenCalledTimes(1)
  expect(await within(sheet).findByText('a1'.repeat(32))).toBeInTheDocument()
})

it('a save key needs a connection, and a failed one says so', async () => {
  keyApi.make.mockRejectedValue(new Error('network'))
  show()
  await userEvent.click(screen.getByRole('button', { name: 'account' }))
  await userEvent.click(await screen.findByRole('button', { name: 'make a save key' }))
  expect(await screen.findByText("couldn't make a save key")).toHaveClass('warn-line')
})

it('sign out waits for a connection', async () => {
  env.online = false
  show()
  await userEvent.click(screen.getByRole('button', { name: 'account' }))
  expect(screen.getByRole('button', { name: 'sign out' })).toBeDisabled()
  expect(await screen.findByRole('button', { name: 'make a save key' })).toBeDisabled()
})

it('a failed sign out says so and keeps the data', async () => {
  env.signOut.mockRejectedValue(new Error('network'))
  show()
  await userEvent.click(screen.getByRole('button', { name: 'account' }))
  await userEvent.click(screen.getByRole('button', { name: 'sign out' }))
  expect(await screen.findByText("couldn't sign out")).toHaveClass('warn-line')
  expect(env.forget).not.toHaveBeenCalled()
  expect(screen.getByRole('button', { name: 'sign out' })).toBeEnabled()
})

const loading = { data: undefined, status: 'pending', fetchStatus: 'fetching' }

beforeEach(() => { db.tripsQ = null })

it('home shows grey rows while trips load, never "no trips yet"', () => {
  db.tripsQ = loading
  show()
  expect(screen.getByRole('status', { name: 'loading' })).toBeInTheDocument()
  expect(screen.queryByText('no trips yet')).toBeNull()
})

it('home says when trips could not load, and retries', async () => {
  const refetch = vi.fn()
  db.tripsQ = { data: undefined, status: 'error', fetchStatus: 'idle', refetch }
  show()
  expect(screen.getByRole('alert')).toHaveTextContent("couldn't load")
  expect(screen.queryByText('no trips yet')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: 'retry' }))
  expect(refetch).toHaveBeenCalled()
})

it('the trip form shows when, where and colour, and keeps budget and notes under "more"', () => {
  render(<MemoryRouter><TripForm onDone={() => {}} /></MemoryRouter>)
  const folds = [...document.querySelectorAll('.fold-toggle')].map((x) => [x.textContent, x.getAttribute('aria-expanded')])
  expect(folds).toEqual([['budget, notes & trip details', 'false']])
  expect(screen.getByLabelText('home base')).toBeVisible()
  expect(screen.getByRole('radiogroup', { name: 'colour' })).toBeVisible()
  expect(screen.getByLabelText('notes')).not.toBeVisible()
})

it('a trip with a budget opens with "more" open', () => {
  render(<MemoryRouter><TripForm trip={trip({ id: 't9', budget: 900 }) as Trip} onDone={() => {}} /></MemoryRouter>)
  expect(screen.getByRole('button', { name: 'budget, notes & trip details' })).toHaveAttribute('aria-expanded', 'true')
})

it('a failed trip save stays open with retry, and retry sends the same trip', async () => {
  db.save.mockRejectedValueOnce(new Error('asleep'))
  const done = vi.fn()
  render(<MemoryRouter><TripForm onDone={done} /></MemoryRouter>)
  await userEvent.type(screen.getByLabelText('name'), 'porto')
  await userEvent.click(screen.getByRole('button', { name: 'save' }))
  expect(await screen.findByText("couldn't save")).toBeInTheDocument()
  expect(done).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: 'retry' }))
  expect(done).toHaveBeenCalled()
  const [a, b] = db.save.mock.calls.map((c) => (c[0] as { id: string }).id)
  expect(a).toEqual(expect.any(String))
  expect(b).toBe(a)
})

it('a trip without a name asks for one', async () => {
  render(<MemoryRouter><TripForm onDone={() => {}} /></MemoryRouter>)
  await userEvent.click(screen.getByRole('button', { name: 'save' }))
  expect(screen.getByText('add a name')).toBeInTheDocument()
})

it('signing out says so while it happens', async () => {
  env.signOut.mockReturnValueOnce(new Promise(() => {}))
  show()
  await userEvent.click(screen.getByRole('button', { name: 'account' }))
  await userEvent.click(within(screen.getByRole('dialog', { name: 'account' })).getByRole('button', { name: 'sign out' }))
  expect(screen.getByRole('button', { name: /^signing out/ })).toHaveAttribute('aria-busy', 'true')
})

describe('the totals say what they count', () => {
  beforeEach(lived)
  const item = (label: string) => within(screen.getByTestId('totals')).getByText(label).closest('[tabindex]') as HTMLElement

  it('hovering a number shows the tooltip listing them', async () => {
    show('/?view=travels')
    await userEvent.hover(item('countries'))
    const tip = screen.getByRole('tooltip')
    expect(tip).toHaveClass('globe-tip')
    expect(tip).toHaveTextContent('2 countries')
    expect(tip).toHaveTextContent('finland · france')
    await userEvent.unhover(item('countries'))
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('cities and trips list theirs too', async () => {
    show('/?view=travels')
    await userEvent.hover(item('cities'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('paris · rovaniemi')
    await userEvent.hover(item('trips'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('europe exchange 2027 · lapland · paris · summer')
  })

  it('a tap or tab shows it too, and escape hides it', async () => {
    show('/?view=travels')
    await userEvent.click(item('cities'))
    expect(screen.getByRole('tooltip')).toHaveTextContent('2 cities')
    expect(item('cities')).toHaveAttribute('aria-describedby', screen.getByRole('tooltip').id)
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

it('a total\'s tooltip floats above the page, so showing it can never move the page', async () => {
  lived()
  show('/?view=travels')
  const cities = within(screen.getByTestId('totals')).getByText('cities').closest('[tabindex]') as HTMLElement
  await userEvent.hover(cities)
  const tip = screen.getByRole('tooltip')
  expect(tip.style.position).toBe('fixed')
  expect(tip.parentElement).toBe(document.body)
})

const items = () => screen.getAllByTestId('trip-item')
// home opens on the list; the calendar is a switch away (remembered on the device)
const asMonth = () => localStorage.setItem('home-show', 'month')
const views = () => within(screen.getByRole('navigation', { name: 'home' })).getAllByRole('link')

describe('trips, the view home opens on', () => {
  it('lists trips by the month they start, each trip\'s side trips in its band, and the sidebar counts down to the next', () => {
    db.trips = europe()
    show()
    expect(views().map((v) => v.textContent)).toEqual(['trips', 'inbox', 'packing', 'travels'])
    expect(views()[0]).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('heading', { level: 2, name: 'upcoming trips' })).toBeInTheDocument()
    expect([...document.querySelectorAll('.home-upcoming .month-h')].map((m) => m.textContent)).toEqual(['january 2027', 'june 2027'])
    const stamp = screen.getByLabelText('where and when')
    expect(stamp).toHaveTextContent(/next.*europe exchange 2027.*in 84 days · 28 jan/)
    // one row per trip, its side trips together under it
    const families = screen.getAllByTestId('trip-family')
    expect(families).toHaveLength(2)
    expect(items().map((r) => r.textContent)).toEqual([
      expect.stringMatching(/europe exchange 2027.*28 jan – 13 jul.*166 nights · in 84 days/),
      expect.stringMatching(/summer.*1 – 10 jun.*in 208 days/),
    ])
    expect(items()[0].getAttribute('href')).toMatch(/^\/trip\/ex/)
    expect(within(families[0]).getByText('side trips of europe exchange 2027')).toBeInTheDocument()
    const sides = within(families[0]).getAllByTestId('side-item')
    expect(sides.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/lapland.*7 – 11 feb/), expect.stringMatching(/paris.*5 – 8 mar/),
    ])
    expect(sides[0]).toHaveAttribute('href', '/trip/lap')
    expect(within(families[1]).queryAllByTestId('side-item')).toHaveLength(0)
  })

  it('a trip shows all its side trips, however many; their own side trips are named', () => {
    const kids = ['a', 'b', 'c', 'd', 'e'].map((n, i) => trip({ id: n, parent_id: 'ex', name: `side ${n}`, start_date: `2027-02-0${i + 1}`, end_date: `2027-02-0${i + 1}` }))
    db.trips = [trip({ id: 'ex', name: 'europe exchange 2027', start_date: '2027-01-28', end_date: '2027-07-13' }), ...kids,
      trip({ id: 'mon', parent_id: 'a', name: 'montserrat', start_date: '2027-02-01', end_date: '2027-02-01' })]
    show()
    const family = screen.getByTestId('trip-family')
    expect(within(family).getAllByTestId('side-item').map((r) => r.querySelector('.side-name')!.textContent)).toEqual(['side a', 'side b', 'side c', 'side d', 'side e'])
    expect(within(family).getAllByTestId('side-item')[0]).toHaveTextContent('+ montserrat')
    expect(within(family).queryByRole('button', { name: /more side trips/ })).toBeNull()
  })

  it('a trip and its side trips wear the flags of where they go instead of a colour; one with no country keeps its colour', () => {
    db.trips = [
      trip({ id: 'ex', name: 'europe exchange 2027', start_date: '2027-01-28', end_date: '2027-07-13', base: place({ country: 'NL' }) }),
      trip({ id: 'ib', parent_id: 'ex', name: 'madrid · lisbon', start_date: '2027-04-10', end_date: '2027-04-18', base: place({ country: 'ES' }) }),
      trip({ id: 'loop', parent_id: 'ex', name: 'the rail loop', start_date: '2027-04-24', end_date: '2027-05-08', base: null }),
    ]
    db.stops = [stop({ trip_id: 'ib', day: '2027-04-15', place: place({ country: 'PT' }) })]
    show()
    const family = screen.getByTestId('trip-family')
    const flags = (el: HTMLElement) => within(el).queryAllByRole('img').map((f) => f.getAttribute('aria-label'))
    expect(flags(within(family).getByTestId('trip-item'))).toEqual(['Netherlands'])
    expect(within(family).getByTestId('trip-item').querySelector('.dot')).toBeNull()
    const [iberia, loop] = within(family).getAllByTestId('side-item')
    expect(flags(iberia)).toEqual(['Spain', 'Portugal'])
    expect(iberia.querySelector('.dot')).toBeNull()
    expect(flags(loop)).toEqual([])
    expect(loop.querySelector('.dot')).not.toBeNull()
    db.stops = []
  })

  it("the calendar puts a trip's flag on the day it starts", () => {
    db.trips = [
      trip({ id: 'ex', name: 'europe exchange 2027', start_date: '2027-01-28', end_date: '2027-07-13', base: place({ country: 'NL' }) }),
      trip({ id: 'ams', parent_id: 'ex', name: 'amsterdam', start_date: '2027-01-30', end_date: '2027-01-31', base: null }),
    ]
    asMonth()
    show()
    const cal = document.querySelector('.home-cal') as HTMLElement
    const flagOn = (d: string) => cal.querySelector(`[data-day="${d}"] .flag`)?.getAttribute('aria-label') ?? null
    expect(flagOn('2027-01-28')).toBe('Netherlands')
    expect(flagOn('2027-01-29')).toBeNull()
    // a side trip with no country of its own shows none
    expect(flagOn('2027-01-30')).toBeNull()
  })

  it('every stretch of colour on the month starts with its flag: a new row, a side trip taking over, the parent carrying on after it', async () => {
    const user = userEvent.setup()
    db.trips = [
      trip({ id: 'ex', name: 'europe exchange 2027', start_date: '2027-01-28', end_date: '2027-07-13', base: place({ country: 'NL' }), color: 0 }),
      trip({ id: 'lap', parent_id: 'ex', name: 'lapland', start_date: '2027-02-07', end_date: '2027-02-11', base: place({ country: 'FI' }), color: 1 }),
    ]
    asMonth()
    show()
    await user.click(screen.getByRole('button', { name: 'next month' }))
    const cal = document.querySelector('.home-cal') as HTMLElement
    const flagged = [...cal.querySelectorAll('[data-day]')].filter((d) => d.querySelector('.flag')).map((d) => `${d.getAttribute('data-day')!.slice(8)} ${d.querySelector('.flag')!.getAttribute('aria-label')}`)
    // mondays start a row; lapland takes over on sunday the 7th and the exchange carries on from friday the 12th
    expect(flagged).toEqual(['01 Netherlands', '07 Finland', '08 Finland', '12 Netherlands', '15 Netherlands', '22 Netherlands'])
    expect(screen.queryByRole('list', { name: 'trips this month' })).toBeNull()
  })

  it('switches between the list and the month, opening on the month the soonest trip starts, and remembers which', async () => {
    const user = userEvent.setup()
    db.trips = europe()
    show()
    expect(screen.queryByTestId('calendar')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'month' }))
    expect(screen.getByRole('button', { name: 'month' })).toHaveAttribute('aria-pressed', 'true')
    expect(localStorage.getItem('home-show')).toBe('month')
    const cal = screen.getByTestId('calendar')
    const heading = screen.getByRole('heading', { level: 2, name: 'upcoming trips' })
    expect(heading.closest('section')).toContainElement(cal)
    expect(screen.queryAllByTestId('trip-item').filter((r) => r.closest('.home-upcoming'))).toHaveLength(0)
    expect(within(cal).getByText('january')).toBeInTheDocument()
    expect(within(cal).getByText('2027')).toBeInTheDocument()
    expect(cal.querySelectorAll('[data-day]')).toHaveLength(31)
    expect(cal.querySelector('[data-day="2027-01-28"]')).toHaveAttribute('data-ribbon', 'start')
    expect(cal.querySelector('[data-day="2027-01-29"]')).toHaveAttribute('data-ribbon', 'on')
    expect(cal.querySelector('[data-day="2027-01-27"]')).not.toHaveAttribute('data-ribbon')
  })

  it('the calendar moves by month, and a side trip takes over its days from its parent', async () => {
    const user = userEvent.setup()
    db.trips = europe()
    asMonth()
    show()
    await user.click(screen.getByRole('button', { name: 'next month' }))
    const cal = screen.getByTestId('calendar')
    expect(within(cal).getByText('february')).toBeInTheDocument()
    const day = (d: string) => cal.querySelector(`[data-day="${d}"]`) as HTMLElement
    expect(day('2027-02-06').style.getPropertyValue('--c')).toBe('var(--g0)')
    expect(day('2027-02-07')).toHaveAttribute('data-ribbon', 'start')
    expect(day('2027-02-07').style.getPropertyValue('--c')).toBe('var(--g1)')
    expect(day('2027-02-11')).toHaveAttribute('data-ribbon', 'end')
    expect(day('2027-02-12').style.getPropertyValue('--c')).toBe('var(--g0)')
    await user.click(screen.getByRole('button', { name: 'previous month' }))
    await user.click(screen.getByRole('button', { name: 'previous month' }))
    expect(within(screen.getByTestId('calendar')).getByText('december')).toBeInTheDocument()
  })

  it('a day in the calendar opens that day in the trip it belongs to (a side trip\'s own day in the side trip)', async () => {
    db.trips = europe()
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    expect(cal.querySelector('[data-day="2027-01-27"]')!.tagName).not.toBe('BUTTON')
    await userEvent.click(within(cal).getByRole('button', { name: /29 jan/ }))
    expect(screen.getByTestId('loc')).toHaveTextContent('/trip/ex?day=2027-01-29')
  })

  it('a side trip\'s day opens the side trip', async () => {
    db.trips = europe()
    asMonth()
    show()
    await userEvent.click(screen.getByRole('button', { name: 'next month' }))
    await userEvent.click(within(screen.getByTestId('calendar')).getByRole('button', { name: /^mon 8 feb/ }))
    expect(screen.getByTestId('loc')).toHaveTextContent('/trip/lap?day=2027-02-08')
  })

  it('a side trip\'s own side trip wears the side trip\'s colour on the month, but its day still opens it', async () => {
    db.trips = [...europe(), trip({ id: 'sau', parent_id: 'lap', name: 'sauna', start_date: '2027-02-08', end_date: '2027-02-09', color: 4 })] as Trip[]
    asMonth()
    show()
    await userEvent.click(screen.getByRole('button', { name: 'next month' }))
    const cal = screen.getByTestId('calendar')
    const day = (d: string) => cal.querySelector(`[data-day="${d}"]`) as HTMLElement
    expect(day('2027-02-08').style.getPropertyValue('--c')).toBe('var(--g1)')
    expect(day('2027-02-09').style.getPropertyValue('--c')).toBe('var(--g1)')
    expect(day('2027-02-09')).toHaveAttribute('data-ribbon', 'on')
    await userEvent.click(within(cal).getByRole('button', { name: /^mon 8 feb/ }))
    expect(screen.getByTestId('loc')).toHaveTextContent('/trip/sau?day=2027-02-08')
  })

  it('beside the month, a side trip\'s own side trips are named on its row, not listed on their own', async () => {
    db.trips = [...europe(), trip({ id: 'sau', parent_id: 'lap', name: 'sauna', start_date: '2027-02-08', end_date: '2027-02-09', color: 4 })] as Trip[]
    asMonth()
    show()
    await userEvent.click(screen.getByRole('button', { name: 'next month' }))
    expect(screen.getByRole('tab', { name: 'on in february · 2' })).toBeInTheDocument()
    const rows = within(screen.getByRole('tabpanel', { name: /on in february/ })).getAllByRole('link')
    expect(rows.map((r) => r.querySelector('.side-row-name')!.textContent)).toEqual(['europe exchange 2027', 'lapland'])
    expect(rows[1].querySelector('.side-row-of')).toHaveTextContent('side trip of europe exchange 2027 · + sauna')
  })

  it('more than two of them are counted', async () => {
    const kid = (id: string, d: string) => trip({ id, parent_id: 'lap', name: id, start_date: d, end_date: d, color: 4 })
    db.trips = [...europe(), kid('a', '2027-02-07'), kid('b', '2027-02-08'), kid('c', '2027-02-09')] as Trip[]
    asMonth()
    show()
    await userEvent.click(screen.getByRole('button', { name: 'next month' }))
    const rows = within(screen.getByRole('tabpanel', { name: /on in february/ })).getAllByRole('link')
    expect(rows).toHaveLength(2)
    expect(rows[1].querySelector('.side-row-of')).toHaveTextContent('side trip of europe exchange 2027 · + 3 side trips')
  })

  it('while a trip is on, the calendar opens on this month and rings today', () => {
    vi.setSystemTime(new Date('2027-02-09T10:00:00'))
    db.trips = [trip({ id: 'fin', name: 'finland', start_date: '2027-02-07', end_date: '2027-02-11' })]
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    expect(within(cal).getByText('february')).toBeInTheDocument()
    expect(cal.querySelector('[aria-current="date"]')).toHaveAttribute('data-day', '2027-02-09')
  })

  it('while you\'re away the sidebar says where you are now, and the trip\'s row says now', () => {
    vi.setSystemTime(new Date('2027-02-08T10:00:00'))
    db.trips = europe()
    show()
    // the innermost trip on today: the side trip, not the summer around it
    expect(screen.getByLabelText('where and when')).toHaveTextContent(/now in.*lapland/)
    expect(screen.getByLabelText('where and when')).not.toHaveTextContent('next')
    expect(items()[0]).toHaveTextContent('now')
  })

  it('a trip without dates is listed last and never leads', () => {
    db.trips = [trip({ id: 'maybe', name: 'someday japan', start_date: null, end_date: null })]
    show()
    expect(screen.getByLabelText('where and when')).not.toHaveTextContent('next')
    expect(items().map((r) => r.textContent)).toEqual([expect.stringContaining('someday japan')])
  })

  it('no trips shows only the empty title, with the + to add one', () => {
    show()
    expect(screen.getByText('no trips yet')).toBeVisible()
    expect(screen.queryByTestId('calendar')).toBeNull()
    expect(screen.getByRole('button', { name: 'add' })).toBeInTheDocument()
    expect(screen.getByLabelText('where and when')).not.toHaveTextContent('next')
    expect(screen.queryByRole('heading', { name: 'past trips' })).toBeNull()
  })

  it('past trips follow once one has ended, newest first', () => {
    db.trips = [trip({ id: 'b', name: 'bali', start_date: '2025-06-01', end_date: '2025-06-09' }), trip({ id: 'c', name: 'crete', start_date: '2026-05-01', end_date: '2026-05-04' })]
    show()
    expect(screen.getByText('nothing coming up')).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'past trips' })).toBeInTheDocument()
    expect(items().map((r) => r.textContent)).toEqual([expect.stringContaining('crete'), expect.stringContaining('bali')])
  })

  it('shows neither the inbox nor the globe', () => {
    db.trips = europe()
    db.links = [{ id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '' }]
    show()
    expect(screen.queryByText('example.com')).toBeNull()
    expect(screen.queryByTestId('totals')).toBeNull()
    expect(db.globe).toBeNull()
  })
})

describe('the switch', () => {
  it('counts what waits in the inbox, and opens each view', async () => {
    db.trips = europe()
    db.links = [
      { id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '' },
      { id: 'l2', trip_id: 'ex', url: 'https://example.com/b', title: 'b', note: '' },
    ]
    show()
    expect(views().map((v) => v.textContent)).toEqual(['trips', 'inbox · 1', 'packing', 'travels'])
    await userEvent.click(views()[1])
    expect(views()[1]).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: /^a/ })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'upcoming trips' })).toBeNull()
    await userEvent.click(views()[2])
    expect(screen.getByRole('region', { name: 'packing' })).toBeInTheDocument()
    await userEvent.click(views()[3])
    expect(screen.getByTestId('totals')).toBeInTheDocument()
    expect(await screen.findByRole('button', { name: 'globe' })).toBeInTheDocument()
  })

  it('an empty inbox says so in a few words', () => {
    show('/?view=inbox')
    expect(screen.getByText('inbox is empty')).toBeInTheDocument()
  })

  it('a link shared before signing in waits at the top of the inbox', () => {
    localStorage.setItem('planner-capture', JSON.stringify({ url: 'https://example.com/z', title: '', text: '' }))
    show('/?view=inbox')
    expect(screen.getByRole('link', { name: /not saved yet/ })).toHaveAttribute('href', '/save')
    expect(screen.queryByText('inbox is empty')).toBeNull()
  })

  it('travels holds the globe and its numbers, titled "life well lived"', () => {
    db.trips = europe()
    show('/?view=travels')
    const totals = screen.getByTestId('totals')
    const title = screen.getByText('life well lived')
    expect(totals).toHaveAttribute('aria-labelledby', title.id)
    expect(totals.closest('.travels-card')).not.toBeNull()
  })
})

describe('the inbox, a few at a time', () => {
  const three = () => [
    { id: 'l1', trip_id: null, url: 'https://example.com/a', title: 'a', note: '', created_at: '2026-11-03' },
    { id: 'l2', trip_id: null, url: 'https://example.com/b', title: 'b', note: '', created_at: '2026-11-02' },
    { id: 'l3', trip_id: null, url: 'https://example.com/c', title: 'c', note: '', created_at: '2026-11-01' },
  ]
  const pick = (name: string) => screen.getByRole('checkbox', { name: `select ${name}` })

  it('every row has a checkbox before its icon; the link and its own "to a trip" still work', async () => {
    db.trips = europe()
    db.links = three()
    show('/?view=inbox')
    expect(screen.queryByRole('button', { name: 'select' })).toBeNull()
    expect(screen.getAllByRole('checkbox', { name: /^select [abc]$/ })).toHaveLength(3)
    const row = pick('a').closest('li')!
    expect(pick('a').compareDocumentPosition(row.querySelector('.site-icon, .icon')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('link', { name: /^a/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'move a to a trip' })).toHaveTextContent('add to a trip')
    expect(screen.queryByRole('region', { name: 'selected links' })).toBeNull()
    await userEvent.click(pick('a'))
    await userEvent.click(pick('c'))
    expect(screen.getByRole('region', { name: 'selected links' })).toHaveTextContent('2 selected')
  })

  it('moves every picked link to one trip at once', async () => {
    db.trips = europe()
    db.links = three()
    db.save.mockClear()
    show('/?view=inbox')
    await userEvent.click(pick('a'))
    await userEvent.click(pick('b'))
    await userEvent.click(screen.getByRole('button', { name: 'move 2 links to a trip' }))
    await userEvent.click(screen.getByRole('option', { name: 'paris' }))
    expect(db.save.mock.calls.map((c) => c[0])).toEqual([{ id: 'l1', trip_id: 'par' }, { id: 'l2', trip_id: 'par' }])
    expect(pick('a')).not.toBeChecked()
    expect(screen.queryByRole('region', { name: 'selected links' })).toBeNull()
  })

  it('moves every picked link into a new trip once it is saved', async () => {
    db.trips = europe()
    db.links = three()
    db.save.mockClear()
    show('/?view=inbox')
    await userEvent.click(pick('a'))
    await userEvent.click(pick('c'))
    await userEvent.click(screen.getByRole('button', { name: 'move 2 links to a trip' }))
    await userEvent.click(screen.getByRole('option', { name: 'new trip' }))
    await userEvent.type(screen.getByRole('textbox', { name: 'name' }), 'porto')
    await userEvent.click(screen.getByRole('button', { name: 'save' }))
    await waitFor(() => expect(db.save).toHaveBeenCalledTimes(3))
    const [made, ...moved] = db.save.mock.calls.map((c) => c[0] as Record<string, unknown>)
    expect(moved).toEqual([{ id: 'l1', trip_id: made.id }, { id: 'l3', trip_id: made.id }])
    await waitFor(() => expect(screen.queryByRole('region', { name: 'selected links' })).toBeNull())
  })

  it('"select all" picks every link (then reads "deselect all"), and delete removes them together', async () => {
    db.links = three()
    db.remove.mockClear()
    show('/?view=inbox')
    expect(screen.queryByRole('checkbox', { name: 'select all' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'select all' }))
    expect(screen.getByRole('region', { name: 'selected links' })).toHaveTextContent('3 selected')
    await userEvent.click(screen.getByRole('button', { name: 'deselect all' }))
    expect(screen.queryByRole('region', { name: 'selected links' })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'select all' }))
    await userEvent.click(screen.getByRole('button', { name: 'delete 3 links' }))
    await waitFor(() => expect(db.remove.mock.calls.map((c) => (c as unknown[])[0])).toEqual(['l1', 'l2', 'l3']))
  })

  it('the bar\'s ✕ lets go of the picks without changing anything', async () => {
    db.links = three()
    db.save.mockClear(); db.remove.mockClear()
    show('/?view=inbox')
    await userEvent.click(pick('b'))
    await userEvent.click(screen.getByRole('button', { name: 'clear selection' }))
    expect(pick('b')).not.toBeChecked()
    expect(screen.queryByRole('region', { name: 'selected links' })).toBeNull()
    expect(db.save).not.toHaveBeenCalled()
    expect(db.remove).not.toHaveBeenCalled()
  })
})

describe('moving between views', () => {
  it('the new view slides in from the side you moved towards, under an underline that slides along', async () => {
    db.trips = europe()
    show()
    const body = () => document.querySelector('.home-body') as HTMLElement
    expect(document.querySelector('.home-views-ink')).not.toBeNull()
    expect(body()).not.toHaveClass('from-right')
    expect(body()).not.toHaveClass('from-left')
    await userEvent.click(views()[2])
    expect(body()).toHaveClass('from-right')
    await userEvent.click(views()[1])
    expect(body()).toHaveClass('from-left')
    await userEvent.click(views()[2])
    expect(body()).toHaveClass('from-right')
  })
})

describe('travels, the scrapbook under the globe', () => {
  const ein = place({ name: 'eindhoven', city: 'eindhoven', country: 'NL', lat: 51.44, lng: 5.48 })
  const rvn = place({ name: 'rovaniemi', city: 'rovaniemi', country: 'FI', lat: 66.5, lng: 25.73 })
  const par = place({ name: 'paris nord', city: 'paris', country: 'FR', lat: 48.88, lng: 2.35 })
  function trips() {
    vi.setSystemTime(new Date('2027-03-01T10:00:00'))
    db.trips = europe().map((t) => (t.id === 'ex' ? { ...t, base: ein } : t))
    db.stops = [
      stop({ id: 'f1', trip_id: 'lap', kind: 'journey', mode: 'flight', day: '2027-02-07', origin: ein, destination: rvn }),
      stop({ id: 'f2', trip_id: 'lap', kind: 'journey', mode: 'flight', day: '2027-02-11', origin: rvn, destination: ein }),
      stop({ id: 'ark', trip_id: 'lap', title: 'arktikum', day: '2027-02-08', place: rvn }),
      stop({ id: 'tr', trip_id: 'par', kind: 'journey', mode: 'train', day: '2027-03-05', origin: ein, destination: par }),
    ] as Stop[]
    db.reviews = [{ id: 'r1', stop_id: 'ark', author_id: 'u1', rating: 5, return_choice: 'yes', outcome: 'done', comments: '' }]
  }

  it('getting around: the distance, and a ticket per kind of journey taken so far', () => {
    trips()
    show('/?view=travels')
    expect(screen.getByRole('heading', { level: 2, name: 'getting around' })).toBeInTheDocument()
    expect(screen.getByText(/\d,\d{3} km/)).toBeInTheDocument()
    expect(screen.getByText(/of the way round the world/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'flights · 2' })).toHaveAttribute('aria-expanded', 'false')
    // the train to paris hasn't happened yet
    expect(screen.queryByRole('button', { name: /^trains/ })).toBeNull()
  })

  it('opening a ticket lists its routes and draws them on the globe; closing it clears them', async () => {
    trips()
    show('/?view=travels')
    const flights = screen.getByRole('button', { name: 'flights · 2' })
    await userEvent.click(flights)
    expect(flights).toHaveAttribute('aria-expanded', 'true')
    const list = screen.getByRole('list', { name: 'flights' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/eindhoven to rovaniemi.*7 feb/), expect.stringMatching(/rovaniemi to eindhoven.*11 feb/),
    ])
    await screen.findByRole('button', { name: 'globe' })
    expect(db.globe!.routes).toEqual([{ line: [[5.48, 51.44], [25.73, 66.5]], mode: 'flight' }, { line: [[25.73, 66.5], [5.48, 51.44]], mode: 'flight' }])
    await userEvent.click(flights)
    expect(db.globe!.routes).toEqual([])
  })

  it('passport: a stamp per country, dated the day you first arrived; tapping one turns the globe there', async () => {
    trips()
    show('/?view=travels')
    expect(screen.getByRole('heading', { level: 2, name: 'passport' })).toBeInTheDocument()
    const stamps = screen.getAllByRole('button', { name: /first stamped/ })
    expect(stamps.map((b) => b.getAttribute('aria-label'))).toEqual(['netherlands · first stamped 28 jan 2027', 'finland · first stamped 7 feb 2027'])
    await screen.findByRole('button', { name: 'globe' })
    await userEvent.click(stamps[1])
    expect(db.globe!.focus).toEqual(expect.objectContaining({ code: 'FI' }))
  })

  it('favourites: the places you loved, each opening its card', () => {
    trips()
    show('/?view=travels')
    expect(screen.getByRole('heading', { level: 2, name: 'favourites' })).toBeInTheDocument()
    const fav = screen.getByRole('link', { name: /arktikum/ })
    expect(fav).toHaveAttribute('href', '/trip/lap?day=2027-02-08&open=ark')
    expect(within(fav).getByLabelText('5 stars')).toBeInTheDocument()
    expect(fav).toHaveTextContent('would go back')
  })

  it('a section with nothing in it stays away', () => {
    db.trips = europe()
    show('/?view=travels')
    expect(screen.queryByRole('heading', { name: 'getting around' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'passport' })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'favourites' })).toBeNull()
    expect(screen.getByTestId('totals')).toBeInTheDocument()
  })
})

describe('packing, one trip at a time from home', () => {
  const lap = trip({ id: 'lap', name: 'lapland', start_date: '2027-02-07', end_date: '2027-02-11' })
  const gr = trip({ id: 'gr', name: 'greece', start_date: '2027-07-20', end_date: '2027-07-30' })
  const old = trip({ id: 'old', name: 'lisbon', start_date: '2026-05-01', end_date: '2026-05-04' })
  beforeEach(() => {
    db.trips = [gr, lap, old]
    db.packing = [
      { id: 'p1', trip_id: 'lap', text: 'thermal gloves', packed_by: [], position: 0 },
      { id: 'p2', trip_id: 'gr', text: 'sunscreen', packed_by: [], position: 0 },
    ]
  })

  const menu = () => screen.getByRole('button', { name: 'packing for which trip' })
  const heads = () => within(screen.getByRole('listbox')).getAllByRole('presentation').map((h) => h.textContent)

  it('opens on the trip coming up next, named on one "packing for" line', () => {
    show('/?view=packing')
    expect(screen.getByText(/packing for/)).toBeInTheDocument()
    expect(menu()).toHaveTextContent('lapland')
    expect(screen.getByRole('list', { name: 'packing' })).toHaveTextContent('thermal gloves')
    // the trip's own colour sits before its name
    expect((menu().querySelector('.pack-swatch') as HTMLElement).style.background).toBe(colourVar(lap.color))
    expect(screen.queryByText('sunscreen')).toBeNull()
    expect(screen.queryByRole('tablist', { name: 'which trips' })).toBeNull()
    expect(screen.queryByRole('tablist', { name: 'trip' })).toBeNull()
  })

  it('another trip is picked from the menu, and the address keeps it', async () => {
    show('/?view=packing')
    await userEvent.click(menu())
    await userEvent.click(screen.getByRole('option', { name: 'greece' }))
    expect(screen.getByRole('list', { name: 'packing' })).toHaveTextContent('sunscreen')
    expect(menu()).toHaveTextContent('greece')
  })

  it('the menu has the trips coming up, then the past ones', async () => {
    show('/?view=packing')
    await userEvent.click(menu())
    expect(heads()).toEqual(['coming up', 'past'])
    expect(within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)).toEqual(['lapland', 'greece', 'lisbon'])
    expect(screen.getByRole('option', { name: 'lapland' })).toHaveAttribute('aria-selected', 'true')
  })

  it('with nothing past there is no past heading', async () => {
    db.trips = [gr, lap]
    show('/?view=packing')
    await userEvent.click(menu())
    expect(heads()).toEqual(['coming up'])
  })

  it('a side trip sits under its parent in the menu, and can be packed for', async () => {
    db.trips = [gr, lap, old, trip({ id: 'ab', parent_id: 'lap', name: 'abisko', start_date: '2027-02-08', end_date: '2027-02-09' })]
    show('/?view=packing&trip=ab')
    expect(menu()).toHaveTextContent('abisko')
    await userEvent.click(menu())
    expect(screen.getByRole('option', { name: 'abisko' })).toHaveAttribute('data-depth', '1')
    expect(heads()).toEqual(['coming up', 'past'])
  })

  it('a trip in the address opens on it', () => {
    show('/?view=packing&trip=gr')
    expect(screen.getByRole('list', { name: 'packing' })).toHaveTextContent('sunscreen')
  })

  it('with no trips there is nothing to pack for', () => {
    db.trips = []
    show('/?view=packing')
    expect(screen.getByText('no trips yet')).toBeInTheDocument()
  })
})

describe('your own holidays on the month', () => {
  const exchange = () => [trip({ id: 'ex', name: 'exchange', start_date: '2027-04-01', end_date: '2027-07-13', base: place({ country: 'NL' }) })] as Trip[]

  it('"add a holiday" picks a first and last day instead of opening trips, and the line under the month names them', async () => {
    const user = userEvent.setup()
    db.trips = exchange()
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    const mark = within(cal).getByRole('button', { name: 'add a holiday' })
    expect(mark).toHaveAttribute('aria-pressed', 'false')
    await user.click(mark)
    expect(mark).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(cal).getByRole('button', { name: /^fri 30 apr/ }))
    await user.click(within(cal).getByRole('button', { name: /^sat 24 apr/ }))
    expect(screen.queryByText('opened trip')).toBeNull()
    expect(cal.querySelector('[data-day="2027-04-24"]')).toHaveAttribute('data-picked')
    expect(cal.querySelector('[data-day="2027-04-30"]')).toHaveAttribute('data-picked')
    expect(cal.querySelector('[data-day="2027-04-23"]')).not.toHaveAttribute('data-picked')
    expect(screen.getByText('sat 24 – fri 30 apr · 7 days')).toBeInTheDocument()
    const add = screen.getByRole('button', { name: 'add holiday' })
    expect(add).toBeDisabled()
    await user.type(screen.getByRole('textbox', { name: 'name these days' }), 'Spring break{Enter}')
    expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Spring break', start_date: '2027-04-24', end_date: '2027-04-30' }))
    // done: marking stops and trip days open their trip again
    expect(mark).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByRole('textbox', { name: 'name these days' })).toBeNull()
  })

  it('"add a holiday" says what to tap at once: the first day, then the last', async () => {
    const user = userEvent.setup()
    db.trips = exchange()
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    await user.click(within(cal).getByRole('button', { name: 'add a holiday' }))
    expect(screen.getByText('tap the first day')).toBeInTheDocument()
    expect(screen.queryByRole('textbox', { name: 'name these days' })).toBeNull()
    await user.click(within(cal).getByRole('button', { name: /^fri 9 apr/ }))
    expect(screen.getByText('fri 9 apr · tap the last day')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'stop marking' }))
    expect(within(cal).getByRole('button', { name: 'add a holiday' })).toHaveAttribute('aria-pressed', 'false')
    expect(screen.queryByText(/tap the/)).toBeNull()
  })

  it('✕ stops marking without saving', async () => {
    const user = userEvent.setup()
    db.trips = exchange()
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    await user.click(within(cal).getByRole('button', { name: 'add a holiday' }))
    await user.click(within(cal).getByRole('button', { name: /^fri 9 apr/ }))
    await user.click(within(cal).getByRole('button', { name: /^fri 9 apr/ }))
    expect(screen.getByText('fri 9 apr · 1 day')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'stop marking' }))
    expect(screen.queryByText('fri 9 apr · 1 day')).toBeNull()
    expect(db.save).not.toHaveBeenCalled()
  })

  it('your holidays wear the same amber rule as public ones on the month and are listed beside it with them, by date', async () => {
    db.trips = exchange()
    db.daysOff = [
      { id: 'sb', name: 'spring break', start_date: '2027-04-24', end_date: '2027-04-30' },
      { id: 'nc', name: 'no classes', start_date: '2027-04-09', end_date: '2027-04-09' },
    ]
    localStorage.setItem('holidays:NL:2027', JSON.stringify({ at: Date.now(), value: [{ date: '2027-04-27', name: "King's Day", local: 'Koningsdag', country: 'NL' }] }))
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    expect(cal.querySelector('[data-day="2027-04-09"]')).toHaveAttribute('data-off')
    expect(cal.querySelector('[data-day="2027-04-27"]')).toHaveAttribute('data-off')
    expect(cal.querySelector('[data-day="2027-04-10"]')).not.toHaveAttribute('data-off')
    expect(within(cal).getByRole('button', { name: /^sat 24 apr/ })).toHaveAccessibleName(/spring break/)
    const list = await screen.findByRole('region', { name: 'holidays in april' })
    await waitFor(() => expect(within(list).getAllByTestId('hol-row')).toHaveLength(3))
    expect(within(list).getAllByTestId('hol-row').map((r) => r.textContent)).toEqual([
      expect.stringContaining('no classes'), expect.stringContaining('spring break'), expect.stringMatching(/king's day/i),
    ])
    expect(within(list).getAllByRole('button', { name: /^edit/ })).toHaveLength(2)
    // the same mark as a public holiday, yours too
    expect(within(list).getAllByTestId('hol-row').every((r) => r.querySelector('.hol-rule'))).toBe(true)
  })

  it('"edit" opens the holiday to rename, move or delete', async () => {
    const user = userEvent.setup()
    db.trips = exchange()
    db.daysOff = [{ id: 'sb', name: 'spring break', start_date: '2027-04-24', end_date: '2027-04-30' }]
    asMonth()
    show()
    await user.click(screen.getByRole('button', { name: 'edit spring break' }))
    const form = screen.getByRole('dialog', { name: 'holiday' })
    const name = within(form).getByRole('textbox', { name: 'name' })
    await user.clear(name)
    await user.type(name, 'may break')
    await user.click(within(form).getByRole('button', { name: 'save' }))
    expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'sb', name: 'may break', start_date: '2027-04-24', end_date: '2027-04-30' }))
  })
})

describe("days you can't travel", () => {
  const june = () => [
    trip({ id: 'nl', name: 'exchange', start_date: '2027-06-01', end_date: '2027-07-13', base: place({ country: 'NL' }) }),
    trip({ id: 'be', parent_id: 'nl', name: 'berlin', start_date: '2027-06-11', end_date: '2027-06-14', color: 3 }),
    trip({ id: 'po', parent_id: 'nl', name: 'porto', start_date: '2027-06-26', end_date: '2027-06-29', color: 5 }),
  ] as Trip[]
  const exams = { id: 'ex', name: 'exams', start_date: '2027-06-14', end_date: '2027-06-25', busy: true }

  it('"add a holiday" asks which: a holiday, or days you can\'t travel', async () => {
    const user = userEvent.setup()
    db.trips = june()
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    await user.click(within(cal).getByRole('button', { name: 'add a holiday' }))
    await user.click(within(cal).getByRole('button', { name: /^mon 14 jun/ }))
    await user.click(within(cal).getByRole('button', { name: /^fri 25 jun/ }))
    const holiday = screen.getByRole('button', { name: 'holiday' })
    const busy = screen.getByRole('button', { name: "can't travel" })
    expect(holiday).toHaveAttribute('aria-pressed', 'true')
    await user.click(busy)
    expect(busy).toHaveAttribute('aria-pressed', 'true')
    expect(holiday).toHaveAttribute('aria-pressed', 'false')
    await user.type(screen.getByRole('textbox', { name: 'name these days' }), 'Exams{Enter}')
    expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'Exams', start_date: '2027-06-14', end_date: '2027-06-25', busy: true }))
  })

  it('a holiday is saved as a holiday', async () => {
    const user = userEvent.setup()
    db.trips = june()
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    await user.click(within(cal).getByRole('button', { name: 'add a holiday' }))
    await user.click(within(cal).getByRole('button', { name: /^fri 4 jun/ }))
    await user.click(within(cal).getByRole('button', { name: /^fri 4 jun/ }))
    await user.type(screen.getByRole('textbox', { name: 'name these days' }), 'no classes{Enter}')
    expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ name: 'no classes', busy: false }))
  })

  it('their days are struck through on the month and listed beside it on their own, apart from holidays', async () => {
    db.trips = june()
    db.daysOff = [exams, { id: 'nc', name: 'no classes', start_date: '2027-06-04', end_date: '2027-06-04' }]
    asMonth()
    show()
    const cal = screen.getByTestId('calendar')
    expect(cal.querySelector('[data-day="2027-06-15"]')).toHaveAttribute('data-busy')
    expect(cal.querySelector('[data-day="2027-06-15"]')).not.toHaveAttribute('data-off')
    expect(cal.querySelector('[data-day="2027-06-04"]')).toHaveAttribute('data-off')
    expect(cal.querySelector('[data-day="2027-06-04"]')).not.toHaveAttribute('data-busy')
    expect(within(cal).getByRole('button', { name: /^tue 15 jun/ })).toHaveAccessibleName(/exams · can't travel/)
    const busy = screen.getByRole('region', { name: "can't travel in june" })
    expect(within(busy).getAllByTestId('busy-row')).toHaveLength(1)
    expect(within(busy).getByTestId('busy-row')).toHaveTextContent('exams')
    expect(within(busy).getByTestId('busy-row').querySelector('.busy-rule')).not.toBeNull()
    const hols = screen.getByRole('region', { name: 'holidays in june' })
    expect(within(hols).getAllByTestId('hol-row')).toHaveLength(1)
    expect(hols).not.toHaveTextContent('exams')
  })

  it('a trip away that lands on them says so in amber beside the month; the exchange itself never does', async () => {
    db.trips = june()
    db.daysOff = [exams]
    asMonth()
    show()
    const on = screen.getByRole('tabpanel', { name: /on in june/ })
    const rows = within(on).getAllByRole('link')
    const berlin = rows.find((r) => r.textContent?.includes('berlin'))!
    expect(berlin.querySelector('.clash-words')).toHaveTextContent("can't travel mon 14 jun · exams")
    expect(rows.filter((r) => r.querySelector('.clash-words'))).toHaveLength(1)
  })

  it('a clash on a side trip\'s own side trip shows on the side trip\'s row beside the month', () => {
    db.trips = [...june(), trip({ id: 'ham', parent_id: 'be', name: 'hamburg', start_date: '2027-06-14', end_date: '2027-06-14', color: 4 })] as Trip[]
    db.daysOff = [exams]
    asMonth()
    show()
    const rows = within(screen.getByRole('tabpanel', { name: /on in june/ })).getAllByRole('link')
    expect(rows.some((r) => r.textContent?.includes('hamburg') && !r.textContent?.includes('berlin'))).toBe(false)
    const berlin = rows.find((r) => r.textContent?.includes('berlin'))!
    expect(berlin.querySelector('.clash-words')).toHaveTextContent("can't travel mon 14 jun · exams")
  })

  it('the trips list says it on the side trip', () => {
    db.trips = june()
    db.daysOff = [exams]
    show()
    const side = screen.getAllByTestId('side-item').find((r) => r.textContent?.includes('berlin'))!
    expect(side.querySelector('.clash-words')).toHaveTextContent("can't travel mon 14 jun · exams")
    expect(screen.getAllByTestId('trip-item')[0].querySelector('.clash-words')).toBeNull()
  })

  it('"edit" on one opens it as can\'t travel, and it can become a holiday', async () => {
    const user = userEvent.setup()
    db.trips = june()
    db.daysOff = [exams]
    asMonth()
    show()
    await user.click(screen.getByRole('button', { name: 'edit exams' }))
    const form = screen.getByRole('dialog', { name: "can't travel" })
    expect(within(form).getByRole('button', { name: "can't travel" })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(form).getByRole('button', { name: 'holiday' }))
    await user.click(within(form).getByRole('button', { name: 'save' }))
    expect(db.save).toHaveBeenCalledWith(expect.objectContaining({ id: 'ex', busy: false }))
  })
})

it("the trip form strikes the days you can't travel in its date picker and says when the trip lands on one", async () => {
  db.trips = [
    trip({ id: 'nl', name: 'exchange', start_date: '2027-06-01', end_date: '2027-07-13' }),
    trip({ id: 'be', parent_id: 'nl', name: 'berlin', start_date: '2027-06-11', end_date: '2027-06-13' }),
  ]
  db.daysOff = [{ id: 'ex', name: 'exams', start_date: '2027-06-14', end_date: '2027-06-25', busy: true }]
  render(<MemoryRouter><TripForm trip={db.trips[1] as Trip} onDone={() => {}} /></MemoryRouter>)
  expect(document.querySelector('.clash-words')).toBeNull()
  await userEvent.click(screen.getByRole('button', { name: /^choose ends/ }))
  const picker = screen.getByRole('dialog', { name: 'ends' })
  const day = within(picker).getByRole('button', { name: /^mon 14 jun/ })
  expect(day).toHaveAttribute('data-busy')
  expect(day).toHaveAccessibleName(/can't travel/)
  expect(within(picker).getByRole('button', { name: /^thu 10 jun/ })).not.toHaveAttribute('data-busy')
  await userEvent.click(day)
  expect(document.querySelector('.clash-words')).toHaveTextContent("can't travel mon 14 jun · exams")
})
