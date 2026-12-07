import { listingTitle } from '../services/listingTitle.js'
import StaySelect from '../components/StaySelect.jsx'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/AuthContext.jsx'
import { propertyApi, mediaUrl } from '../services/properties.js'
import { featuredPreview } from '../data/propertyPreview.js'
import { PreviewCards } from './properties/PropertyPreview.jsx'

const destinations = [
  { name: 'San Jose', line: 'City stays & tech escapes', className: 'sj-sanjose' },
  { name: 'Santa Clara', line: 'Stay near everything', className: 'sj-santaclara' },
  { name: 'Palo Alto', line: 'Thoughtful weekend retreats', className: 'sj-paloalto' },
  { name: 'Mountain View', line: 'A new place to unwind', className: 'sj-mountainview' },
]
const dateLocal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const today = () => dateLocal(new Date())
const money = (value) => `$${Number(value).toLocaleString('en-US', { maximumFractionDigits: 0 })}`

function Listing({ item }) {
  const image = item.thumbnail_url && mediaUrl(item.thumbnail_url)
  return (
    <Link className="sj-listing" to={`/properties/${item.property_id}`}>
      <div className="sj-listing-media">
        {image ? <img src={image} alt={listingTitle(item.title)} loading="lazy" /> : <div className="sj-image-fallback"><span>STAYNEST</span></div>}
        {item.rating != null && <span className="sj-rating">★ {Number(item.rating).toFixed(1)}</span>}
      </div>
      <div className="sj-listing-info">
        <div><strong>{listingTitle(item.title)}</strong><small>{item.city} · {item.capacity} guests</small></div>
        <span className="sj-price"><b>{money(item.nightly_price)}</b><small>/ night</small></span>
      </div>
    </Link>
  )
}

export default function HomePage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const [location, setLocation] = useState('')
  const [checkIn, setCheckIn] = useState('')
  const [checkOut, setCheckOut] = useState('')
  const [guests, setGuests] = useState(2)
  const [featured, setFeatured] = useState([])
  const [loading, setLoading] = useState(false)
  const [unavailable, setUnavailable] = useState(false)
  const [dateError, setDateError] = useState('')

  useEffect(() => {
    // Search is protected by existing backend authentication. Never invent inventory.
    if (!user) {
      setFeatured([])
      setLoading(false)
      setUnavailable(false)
      return
    }
    let live = true
    setLoading(true)
    propertyApi.search({ sort: 'rating', page: 1, page_size: 6 })
      .then(({ data }) => { if (live) { setFeatured(Array.isArray(data?.items) ? data.items : []); setUnavailable(false) } })
      .catch(() => { if (live) setUnavailable(true) })
      .finally(() => { if (live) setLoading(false) })
    return () => { live = false }
  }, [user])

  function search(e) {
    e.preventDefault()
    if ((checkIn && !checkOut) || (!checkIn && checkOut) || (checkIn && checkOut && checkOut <= checkIn)) {
      setDateError('Choose a valid check-in and check-out date.')
      return
    }
    setDateError('')
    const p = new URLSearchParams()
    if (location.trim()) p.set('location', location.trim())
    if (checkIn) p.set('check_in', checkIn)
    if (checkOut) p.set('check_out', checkOut)
    p.set('guests', String(guests))
    navigate(`/properties?${p.toString()}`)
  }

  return (
    <div className="sj-home">
      <section className="sj-hero">
        <div className="sj-hero-copy">
          <span className="sj-eyebrow"><i /> DISCOVER YOUR NEXT ESCAPE</span>
          <h1>Stay somewhere <em>extraordinary.</em></h1>
          <p>Thoughtfully chosen stays. New places to love. Your next story starts here.</p>
          <div className="sj-hero-points"><span>✦ Handpicked experiences</span><span>✦ Flexible stays</span></div>
        </div>
        <div className="sj-hero-art" aria-hidden="true">
          <div className="sj-art-halo"/><div className="sj-art-window"><div className="sj-art-sky"/><div className="sj-art-ridge"/><div className="sj-art-floor"/><div className="sj-art-chair"/></div>
          <div className="sj-art-label"><span>THE ART OF GETTING AWAY</span><b>Explore more. Feel more.</b></div>
        </div>
      </section>

      <form className="sj-searchbar" onSubmit={search} aria-label="Find a stay">
        <label className="sj-search-field sj-where"><span>WHERE</span><input aria-label="Destination" value={location} onChange={e => setLocation(e.target.value)} placeholder="Search destinations" /></label>
        <label className="sj-search-field"><span>CHECK IN</span><input aria-label="Check-in date" type="date" min={today()} value={checkIn} onChange={e => setCheckIn(e.target.value)} /></label>
        <label className="sj-search-field"><span>CHECK OUT</span><input aria-label="Check-out date" type="date" min={checkIn || today()} value={checkOut} onChange={e => setCheckOut(e.target.value)} /></label>
        <div className="sj-search-field sj-guests"><span>GUESTS</span><StaySelect aria-label="Guests" value={guests} onChange={e => setGuests(Number(e.target.value))}>{Array.from({length:16},(_,i)=>i+1).map(n=><option key={n} value={n}>{n} {n===1?'guest':'guests'}</option>)}</StaySelect></div>
        <button className="sj-search-submit" type="submit"><span>Search stays</span><span aria-hidden="true">↗</span></button>
      </form>
      {dateError && <p className="sj-form-error" role="alert">{dateError}</p>}

      <section className="sj-section sj-featured" aria-labelledby="sj-featured-title">
        <div className="sj-section-top"><div><span className="sj-kicker">YOUR PERFECT PLACE</span><h2 id="sj-featured-title">Stays worth discovering</h2><p>Find a home away from home.</p></div><Link to="/properties" className="sj-view-all">Explore stays <span>↗</span></Link></div>
        {user && loading ? <p className="sj-state" role="status">Finding stays…</p> : user && featured.length > 0 ? <div className="sj-listings">{featured.map(it=><Listing key={it.property_id} item={it}/>)}</div> :
          (!user || unavailable) ? <>
            <p className="sj-preview-note">{user ? 'Live listings are unavailable. ' : ''}Seed data preview. Prices are illustrative and availability is unverified.</p>
            <PreviewCards listings={featuredPreview} />
          </> : <p className="sj-state">No live listings are available.</p>}
      </section>

      <section className="sj-section" aria-labelledby="sj-destinations-title">
        <div className="sj-section-top"><div><span className="sj-kicker">THE POSSIBILITIES</span><h2 id="sj-destinations-title">Where to next?</h2><p>Find your kind of place, one neighborhood at a time.</p></div><Link to="/properties" className="sj-view-all">Browse all stays <span>↗</span></Link></div>
        <div className="sj-destinations">{destinations.map((d,i)=><Link key={d.name} to={`/properties?location=${encodeURIComponent(d.name)}`} className={`sj-destination ${d.className}`}><span className="sj-destination-count">0{i+1} / CALIFORNIA</span><div><h3>{d.name}</h3><p>{d.line}</p></div><span className="sj-destination-arrow">↗</span></Link>)}</div>
      </section>

      <section className="sj-banner"><div><span className="sj-kicker">MORE THAN A PLACE TO SLEEP</span><h2>Travel your way.</h2><p>From a weekend escape to a longer stay, find a space that feels right.</p><Link to="/ai" className="sj-action">Discover with AI <span>↗</span></Link></div><div className="sj-banner-mark" aria-hidden="true">S<span>✦</span>N</div></section>
      <footer className="sj-footer"><strong>Stay<span>Nest</span></strong><p>Find your place. Make it yours.</p><small>Rental marketplace demonstration · DATA 260 Group 1</small></footer>
    </div>
  )
}
