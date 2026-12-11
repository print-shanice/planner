import { useEffect, useState, type ReactNode } from 'react'
import type { Place } from '../../lib/types'
import { hasPoint } from '../../lib/walk'
import { Icon } from '../../components/Icon'
import { SearchResults, usePlaceField } from '../plan/usePlaceSearch'

type Near = { lat: number; lng: number } | null

type Props = {
  label: string; name: string; place: Place | null; near?: Near; autoFocus?: boolean
  onName: (name: string) => void
  // a place found by its name: it can fill the name too
  onPlace: (p: Place | null) => void
  // a location searched for on its own: the name stays as it is
  onLocation: (p: Place) => void
  // opened to say where it is (a line's pin+): the location search is open, with the name in it
  locating?: boolean
  foot?: ReactNode
}

// one field for a name and its place: typing searches for real places, picking one fills both;
// a name that isn't on the map (an airbnb) says where it is with "add location"
export function NamePlace({ label, name, place, near, autoFocus, onName, onPlace, onLocation, locating = false, foot }: Props) {
  const field = usePlaceField(near, (p) => { onPlace(p); field.clear() })
  const [open, setOpen] = useState(locating)
  const { change } = field
  // a name alone (an imported line) isn't a location yet
  const located = !!place && (hasPoint(place) || !!place.address)
  return (
    <div className="name-place">
      <input className="title-input" aria-label={label} placeholder={label} value={name} autoFocus={autoFocus} autoComplete="off"
        onChange={(e) => { onName(e.target.value); if (!located) change(e.target.value) }} />
      {located ? (
        <div className="name-place-at">
          <Icon name="pin" size={16} />
          <span>{[place.address, place.city].filter(Boolean).join(', ') || place.name}</span>
          <button type="button" className="icon-btn" aria-label="clear location" onClick={() => { onPlace(null); field.clear() }}><Icon name="close" size={16} /></button>
        </div>
      ) : (<>
        <SearchResults field={field} label="places" quiet />
        {open
          ? <LocationSearch start={locating ? name : ''} near={near} onPick={(p) => { setOpen(false); field.clear(); onLocation(p) }} onCancel={() => setOpen(false)} foot={foot} />
          : <button type="button" className="add-location" onClick={() => { field.clear(); setOpen(true) }}><Icon name="plus" size={16} /><span>add location</span></button>}
      </>)}
    </div>
  )
}

// an address or a place, searched for; one the search doesn't know is kept as typed (no pin)
function LocationSearch({ start, near, onPick, onCancel, foot }: { start: string; near?: Near; onPick: (p: Place) => void; onCancel: () => void; foot?: ReactNode }) {
  const field = usePlaceField(near, onPick)
  const { q, change, run, busy, picking, results, failed } = field
  useEffect(() => { if (start.trim()) { change(start); void run(start, 1) } }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const typed = q.trim()
  const keepable = !!typed && typed !== start.trim() && !busy && !picking && (results !== null || failed)
  return (
    <div className="location-search">
      <div className="search-box">
        <Icon name="pin" size={16} />
        <input type="search" aria-label="location" placeholder="address or place" value={q} autoFocus enterKeyHint="search" autoComplete="off"
          onFocus={(e) => e.currentTarget.select()} onChange={(e) => change(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void run(q, 1) } }} />
        <button type="button" className="icon-btn" aria-label="cancel location" onClick={onCancel}><Icon name="close" size={16} /></button>
      </div>
      <SearchResults field={field} label="locations" />
      {keepable && <button type="button" className="add-location" onClick={() => onPick({ name: '', address: typed, lat: null, lng: null })}>use “{typed}”</button>}
      {foot}
    </div>
  )
}
