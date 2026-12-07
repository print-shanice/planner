import { leaveFor, originOf, readTrail } from '../../src/lib/trail'

beforeEach(() => sessionStorage.clear())

const from = (label: string, to = '/') => ({ label, to })

it('remembers where a trip was opened from', () => {
  leaveFor('bcn', from('june', '/?month=2027-06'), 0)
  expect(originOf('bcn', 1)).toEqual(expect.objectContaining({ idx: 0, trip: 'bcn', label: 'june', to: '/?month=2027-06' }))
})

it('still knows after steps inside the trip', () => {
  leaveFor('bcn', from('june'), 0)
  expect(originOf('bcn', 3)?.label).toBe('june')
})

it('knows nothing of a trip that was not opened from somewhere', () => {
  leaveFor('bcn', from('june'), 0)
  expect(originOf('eu', 1)).toBeNull()
  expect(originOf('bcn', 0)).toBeNull()
})

it('a side trip opened from its parent goes back there, and the parent still goes back to where it came from', () => {
  leaveFor('eu', from('all trips'), 0)
  leaveFor('bcn', from('euro summer', '/trip/eu?day=2027-03-04'), 1)
  expect(originOf('bcn', 2)?.label).toBe('euro summer')
  // back on euro summer (step 1)
  expect(originOf('eu', 1)?.label).toBe('all trips')
})

it('a sibling opened from a sibling goes back to that sibling', () => {
  leaveFor('a', from('all trips'), 0)
  leaveFor('b', from('a'), 1)
  leaveFor('a', from('b'), 2)
  expect(originOf('a', 3)?.label).toBe('b')
  expect(originOf('b', 2)?.label).toBe('a')
})

it('opening something new forgets the steps that were ahead', () => {
  leaveFor('eu', from('all trips'), 0)
  leaveFor('bcn', from('euro summer'), 1)
  // back home, then into another trip from there
  leaveFor('jp', from('travels'), 0)
  expect(readTrail().map((s) => s.trip)).toEqual(['jp'])
  expect(originOf('eu', 1)).toBeNull()
})

it('copes with a broken record', () => {
  sessionStorage.setItem('planner.trail', 'nonsense')
  expect(originOf('bcn', 1)).toBeNull()
  leaveFor('bcn', from('june'), 0)
  expect(originOf('bcn', 1)?.label).toBe('june')
})
