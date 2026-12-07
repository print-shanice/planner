import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { trip } from '../factories'
import type { Trip } from '../../src/lib/types'

const db = vi.hoisted(() => ({ trips: [] as unknown[] }))
vi.mock('../../src/lib/queries', () => ({
  useTrips: () => ({ data: db.trips, isLoading: false }),
  useStops: () => ({ data: [] }),
  useCosts: () => ({ data: [] }),
  useLinks: () => ({ data: [] }),
  usePacking: () => ({ data: [] }),
  useFiles: () => ({ data: [] }),
  useMembers: () => ({ data: [{ email: 'shanice@x.com', user_id: 'u1', name: 'shanice', color: 0 }] }),
  useRates: () => ({ data: null }),
  useReviews: () => ({ data: [] }),
  useDaysOff: () => ({ data: [] }),
  useSave: () => ({ mutateAsync: vi.fn(), mutate: vi.fn(), isPending: false }),
  useRemove: () => ({ mutateAsync: vi.fn(), isPending: false }),
}))
vi.mock('../../src/lib/offline', () => ({ useCanEdit: () => true, useOnline: () => true }))
vi.mock('../../src/features/map/MapTab', () => ({ MapTab: () => <p>map here</p> }))

import { TripPage } from '../../src/features/trip/TripPage'
import { TrailFrom, TripLink } from '../../src/features/trip/trail'
import { Calendar } from '../../src/features/home/Calendar'

function Month() {
  return (
    <TrailFrom value={{ label: 'june 2027' }}>
      <p>the month</p>
      <TripLink to="/trip/bcn?day=2027-06-10">10 jun</TripLink>
    </TrailFrom>
  )
}

function show(path: string, home: JSX.Element = <Month />) {
  window.history.replaceState(null, '', `/#${path}`)
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })}>
      <HashRouter>
        <Routes>
          <Route path="/" element={home} />
          <Route path="/trip/:id" element={<TripPage />} />
        </Routes>
      </HashRouter>
    </QueryClientProvider>,
  )
}

const title = (name: string) => screen.findByRole('heading', { level: 1, name })

beforeEach(() => {
  sessionStorage.clear()
  db.trips = [
    trip({ id: 'eu', name: 'euro summer', start_date: '2027-01-28', end_date: '2027-07-13' }),
    trip({ id: 'bcn', parent_id: 'eu', name: 'barcelona', start_date: '2027-06-08', end_date: '2027-06-12' }),
    trip({ id: 'par', parent_id: 'eu', name: 'paris', start_date: '2027-02-19', end_date: '2027-02-23' }),
  ] as Trip[]
})

it('a side trip opened from the month goes back to the month, not its parent', async () => {
  show('/')
  await userEvent.click(screen.getByRole('link', { name: '10 jun' }))
  await title('barcelona')
  await userEvent.click(screen.getByRole('link', { name: 'back to june 2027' }))
  expect(await screen.findByText('the month')).toBeInTheDocument()
})

it('switching sections inside the trip still goes back to where it was opened from', async () => {
  show('/')
  await userEvent.click(screen.getByRole('link', { name: '10 jun' }))
  await title('barcelona')
  const sections = within(screen.getByRole('navigation', { name: 'trip sections' }))
  await userEvent.click(sections.getByRole('button', { name: 'money' }))
  await userEvent.click(sections.getByRole('button', { name: 'notes' }))
  await screen.findByRole('region', { name: 'notes' })
  await userEvent.click(screen.getByRole('link', { name: 'back to june 2027' }))
  expect(await screen.findByText('the month')).toBeInTheDocument()
})

it('a side trip picked from another side trip goes back to that one', async () => {
  show('/trip/par')
  await userEvent.click(screen.getByRole('button', { name: /paris/ }))
  await userEvent.click(within(screen.getByRole('dialog', { name: 'trips' })).getByRole('link', { name: /barcelona/ }))
  await title('barcelona')
  await userEvent.click(screen.getByRole('link', { name: 'back to paris' }))
  await title('paris')
  // and paris, opened by a link of its own, goes up to its trip
  expect(screen.getByRole('link', { name: 'back to euro summer' })).toHaveAttribute('href', '#/trip/eu')
})

it('a trip opened by a link of its own goes up a level', async () => {
  show('/trip/bcn')
  expect(await screen.findByRole('link', { name: 'back to euro summer' })).toHaveAttribute('href', '#/trip/eu')
})

it('the home month keeps its month through a trip and back', async () => {
  show('/', <Calendar trips={db.trips as Trip[]} today="2026-12-07" />)
  expect(screen.getByRole('group', { name: 'january 2027' })).toBeInTheDocument()
  for (let i = 0; i < 5; i++) await userEvent.click(screen.getByRole('button', { name: 'next month' }))
  expect(window.location.hash).toBe('#/?month=2027-06')
  await userEvent.click(screen.getByRole('button', { name: 'thu 10 jun' }))
  await title('barcelona')
  await userEvent.click(screen.getByRole('link', { name: 'back to june 2027' }))
  expect(await screen.findByRole('group', { name: 'june 2027' })).toBeInTheDocument()
})
