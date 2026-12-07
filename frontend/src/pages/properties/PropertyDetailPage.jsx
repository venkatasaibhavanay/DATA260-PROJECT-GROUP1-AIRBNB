// Property detail (API doc 7.1/7.4/15, spec 13.4): gallery, details, price estimate, availability calendar
// with live WebSocket updates, save/unsave and "Request to book".
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext.jsx'
import { availabilitySocketUrl, label, mediaUrl, propertyApi } from '../../services/properties.js'
import Calendar, { rangeFor } from './Calendar.jsx'
import { parseDate, validateStay } from '../bookings/bookingDomain.js'
import ListingExperience, { StayBookingPanel } from './ListingExperience.jsx'
import { ErrorNotice, PropertiesNav, RequireAuth, addDays, describeError, money, nightsBetween, overlaps,
  today } from './common.jsx'

const WINDOW_DAYS = 365

function datesIn(start, end) {
  const out = []
  for (let d = start; d < end; d = addDays(d, 1)) out.push(d)
  return out
}

function useLiveAvailability(propertyId, onMessage, onReconnect) {
  const [connected, setConnected] = useState(false)
  const handler = useRef(onMessage)
  handler.current = onMessage
  const reconnected = useRef(onReconnect)
  reconnected.current = onReconnect
  useEffect(() => {
    let ws = null
    let stopped = false
    let retry = null
    let openedBefore = false
    const open = () => {
      ws = new WebSocket(availabilitySocketUrl(propertyId))
      ws.onopen = () => {
        setConnected(true)
        // Changes made while the socket was down were pushed to nobody: reload them.
        if (openedBefore) reconnected.current?.()
        openedBefore = true
      }
      ws.onmessage = (e) => {
        const receivedAt = Date.now()
        try {
          const msg = JSON.parse(e.data)
          if (msg.type === 'availability_changed') handler.current(msg, receivedAt)
        } catch { /* ignore malformed frames */ }
      }
      ws.onclose = (e) => {
        setConnected(false)
        if (!stopped && e.code !== 4401 && e.code !== 4404) retry = setTimeout(open, 3000)
      }
    }
    open()
    return () => { stopped = true; clearTimeout(retry); ws && ws.close() }
  }, [propertyId])
  return connected
}

function Detail() {
  const { id } = useParams()
  const propertyId = Number(id)
  const { user } = useAuth()
  const navigate = useNavigate()
  const [sp, setSp] = useSearchParams()
  const inParam = sp.get('check_in')
  const outParam = sp.get('check_out')
  const checkIn = parseDate(inParam) ? inParam : ''
  const checkOut = checkIn && parseDate(outParam) ? outParam : ''
  const [prop, setProp] = useState(null)
  const [error, setError] = useState(null)
  const [avail, setAvail] = useState({ version: null, ranges: [] })
  const [flash, setFlash] = useState([])
  const [live, setLive] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState(null)
  const [requestedGuests, setGuests] = useState(Number(sp.get('guests') || 1))
  const [confirmedSelection, setConfirmedSelection] = useState(null)
  const detailRequest = useRef(0)
  const validDateRange = !validateStay({ checkIn, checkOut, guests: 1, capacity: 1 })
  const selection = validDateRange ? `${checkIn}:${checkOut}` : null

  const loadDetail = useCallback(() => {
    const request = ++detailRequest.current
    setConfirmedSelection(null)
    return propertyApi.get(propertyId, validDateRange ? checkIn : '', validDateRange ? checkOut : '')
      .then(({ data }) => {
        if (request !== detailRequest.current) return
        setProp(data)
        setError(null)
        setConfirmedSelection(selection)
      })
      .catch((e) => {
        if (request === detailRequest.current) setError(describeError(e))
      })
  }, [propertyId, checkIn, checkOut, validDateRange, selection])
  useEffect(() => {
    loadDetail()
    return () => { detailRequest.current++ }
  }, [loadDetail])

  const loadAvailability = useCallback(() => {
    const start = today()
    return propertyApi.availability(propertyId, start, addDays(start, WINDOW_DAYS))
      .then((res) => setAvail({ version: res.data.availability_version, ranges: res.data.unavailable_ranges }))
      .catch(() => {})
  }, [propertyId])
  useEffect(() => { loadAvailability() }, [loadAvailability])

  const connected = useLiveAvailability(propertyId, (msg, receivedAt) => {
    setAvail((prev) => {
      if (prev.version != null && msg.availability_version <= prev.version) return prev
      const before = new Set(prev.ranges.flatMap((r) => datesIn(r.start_date, r.end_date)))
      const nowDates = msg.unavailable_ranges.flatMap((r) => datesIn(r.start_date, r.end_date))
      setFlash(nowDates.filter((d) => !before.has(d)))
      return { version: msg.availability_version, ranges: msg.unavailable_ranges }
    })
    setLive({ latencyMs: Math.max(0, receivedAt - Date.parse(msg.event_timestamp)), at: new Date(receivedAt) })
    loadDetail()
  }, () => { loadAvailability(); loadDetail() })

  const setDates = (ci, co) => {
    const next = new URLSearchParams(sp)
    if (ci) next.set('check_in', ci); else next.delete('check_in')
    if (co) next.set('check_out', co); else next.delete('check_out')
    setSp(next, { replace: true })
  }
  const blockedNight = (iso) => Boolean(rangeFor(avail.ranges, iso))
  const choosingOut = Boolean(checkIn) && !checkOut
  const onDayClick = (iso) => {
    if (!checkIn || checkOut || iso <= checkIn) return setDates(iso, '')
    setDates(checkIn, iso)
  }
  const isDisabled = (iso, r) => {
    if (choosingOut && iso > checkIn) return datesIn(checkIn, iso).some(blockedNight) || nightsBetween(checkIn, iso) > 30
    return Boolean(r)
  }

  const datesChosen = Boolean(checkIn && checkOut)
  const conflictNow = datesChosen && avail.ranges.some((r) => overlaps(checkIn, checkOut, r.start_date, r.end_date))
  const currentQuote = selection !== null && selection === confirmedSelection
  const unavailable = conflictNow || (currentQuote && prop?.available_for_dates === false)
  const isGuest = user?.role === 'guest'
  const isOwner = user?.role === 'host' && prop?.host?.host_id === Number(user.id)
  const guests = Number.isInteger(requestedGuests) && requestedGuests >= 1 && requestedGuests <= prop?.capacity
    ? requestedGuests : 1
  const hostReady = prop?.host?.can_accept_bookings === true
  const canRequest = isGuest && hostReady && prop?.status === 'active' && currentQuote && prop.available_for_dates === true && !unavailable

  async function toggleSave() {
    setSaving(true)
    setNotice(null)
    try {
      if (prop.is_saved) await propertyApi.unsave(propertyId)
      else await propertyApi.save(propertyId)
      setProp({ ...prop, is_saved: !prop.is_saved })
    } catch (e) {
      const info = describeError(e)
      if (info.code === 'ALREADY_SAVED') setProp({ ...prop, is_saved: true })
      else if (info.code === 'SAVED_PROPERTY_NOT_FOUND') setProp({ ...prop, is_saved: false })
      else setNotice(info)
    } finally {
      setSaving(false)
    }
  }

  if (error) {
    return (<><PropertiesNav /><section className="card"><h1>Property unavailable</h1>
      <ErrorNotice info={error} /><p><Link to="/properties">Back to search</Link></p></section></>)
  }
  if (!prop) return <><PropertiesNav /><p className="muted">Loading property…</p></>

  const photos = prop.photos.map((photo) => mediaUrl(photo.url))
  const checkout = () => {
    if (!canRequest) return
    const query = new URLSearchParams({ property_id: String(propertyId), check_in: checkIn, check_out: checkOut, guests: String(guests) })
    navigate(`/bookings?${query}`)
  }
  let message = ''
  if (!isGuest) message = 'Sign in as a guest to request a booking.'
  else if (prop.status !== 'active') message = 'This listing is not accepting reservations.'
  else if (!hostReady) message = prop.host?.can_accept_bookings === false
    ? 'This listing does not have a registered host who can accept reservations.'
    : 'We couldn’t verify this host. Please try again later.'
  else if (!datesChosen) message = 'Choose dates to check availability.'
  else if (!validDateRange) message = validateStay({ checkIn, checkOut, guests, capacity: prop.capacity })
  else if (unavailable) message = conflictNow && live ? 'These dates were just booked. Choose other dates.' : 'These dates are unavailable.'
  else if (!canRequest) message = 'Confirming availability for your dates…'

  return (
    <ListingExperience listing={{ ...prop, city: prop.address.city, state: prop.address.state }}
      photos={photos} back="/properties"
      actions={<div className="actions">
        {prop.status !== 'active' && <span className={`status-pill ${prop.status}`}>{label(prop.status)}</span>}
        {isGuest && hostReady && prop.status === 'active' && <Link className="btn" to={`/messaging-reviews?property=${propertyId}`}>Contact host</Link>}
        {isGuest && <button type="button" className="btn" onClick={toggleSave} disabled={saving}
          aria-pressed={prop.is_saved}>{prop.is_saved ? '♥ Saved' : '♡ Save'}</button>}
        {isOwner && <>
          <Link className="btn" to={`/properties/host/${propertyId}/edit`}>Edit listing</Link>
          <Link className="btn" to={`/properties/host/${propertyId}/availability`}>Manage availability</Link>
        </>}
        <ErrorNotice info={notice} />
      </div>}
      availability={<section>
        <h2>Availability</h2>
        <p>{choosingOut ? 'Now pick your check-out date.' : 'Pick check-in, then check-out.'}</p>
        <Calendar ranges={avail.ranges} selStart={checkIn} selEnd={checkOut} onDayClick={onDayClick}
          isDisabled={isDisabled} flash={flash} />
        <div className="cal-legend"><span className="l-blocked">Unavailable</span><span className="l-sel">Your dates</span></div>
        <p className="prop-live" aria-live="polite">
          <span className={`dot ${connected ? 'on' : ''}`} />{connected ? 'Live updates on' : 'Live updates offline'}
          {live && <> · last change at {live.at.toLocaleTimeString()} ({Math.round(live.latencyMs)} ms after the event)</>}
        </p>
      </section>}
      booking={<StayBookingPanel price={money(prop.nightly_price)} capacity={prop.capacity}
        checkIn={checkIn} checkOut={checkOut} guests={guests}
        onDates={setDates} onGuests={setGuests} estimate={currentQuote ? prop.price_estimate : null}
        canRequest={canRequest} onRequest={checkout} message={message} />} />
  )
}

export default function PropertyDetailPage() {
  const { id } = useParams()
  return <RequireAuth><Detail key={id} /></RequireAuth>
}
