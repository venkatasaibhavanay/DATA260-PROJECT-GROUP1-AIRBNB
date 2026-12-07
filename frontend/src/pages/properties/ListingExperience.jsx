import { listingTitle } from '../../services/listingTitle.js'
import StaySelect from '../../components/StaySelect.jsx'
import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { label } from '../../services/properties.js'
import { addDays, money, today } from './common.jsx'
import './listingExperience.css'

const amenityIcons = {
  wifi: '◔', kitchen: '♨', parking: '▣', washer: '◉', air_conditioning: '❄',
  heating: '♨', pool: '≈', pet_friendly: '♡', workspace: '▤', tv: '▭',
  hot_tub: '≈', ev_charger: 'ϟ',
}

function ListingGallery({ photos, title }) {
  const dialog = useRef(null)
  const opener = useRef(null)
  const [index, setIndex] = useState(0)
  if (!photos.length) return <div className="sj-gallery-empty">Photos are unavailable for this stay.</div>

  function open(event, next) {
    opener.current = event.currentTarget
    setIndex(next)
    dialog.current.showModal()
  }

  const move = (direction) => setIndex((current) => (current + direction + photos.length) % photos.length)

  return (
    <>
      <div className={`sj-stay-gallery sj-stay-gallery--${Math.min(3, photos.length)}`}>
        {photos.slice(0, 3).map((src, position) => (
          <button key={`${src}-${position}`} type="button" className="sj-stay-photo"
            onClick={(event) => open(event, position)} aria-label={`View photo ${position + 1}`}>
            <img src={src} alt={`${title}, photo ${position + 1}`} />
          </button>
        ))}
        <button type="button" className="sj-photo-all" onClick={(event) => open(event, 0)}>
          <span aria-hidden="true">▦</span> All photos <span className="sj-photo-count">{photos.length}</span>
        </button>
      </div>
      <dialog ref={dialog} className="sj-photo-dialog" aria-label={`Photos of ${title}`}
        onClose={() => opener.current?.focus()} onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault()
            move(event.key === 'ArrowLeft' ? -1 : 1)
          }
        }}>
        <div className="sj-photo-dialog-top">
          <span aria-live="polite">Photo {index + 1} of {photos.length}</span>
          <button type="button" className="btn" onClick={() => dialog.current.close()}>Close</button>
        </div>
        <img src={photos[index]} alt={`${title}, photo ${index + 1}`} />
        {photos.length > 1 && (
          <div className="sj-photo-dialog-controls">
            <button type="button" className="btn" onClick={() => move(-1)}>← Previous photo</button>
            <button type="button" className="btn" onClick={() => move(1)}>Next photo →</button>
          </div>
        )}
      </dialog>
    </>
  )
}

export function StayBookingPanel({
  preview, price, capacity, checkIn, checkOut, guests, onDates, onGuests, nights,
  estimate, canRequest, onRequest, message,
}) {
  return (
    <aside className="sj-stay-booking" aria-label="Booking panel">
      <div className="sj-stay-rate"><strong>{price}</strong><span> / night</span></div>
      <div className="sj-stay-inputs">
        <label><span>Check-in</span><input type="date" min={today()} value={checkIn}
          onChange={(event) => onDates(event.target.value, '')} /></label>
        <label><span>Check-out</span><input type="date" min={checkIn ? addDays(checkIn, 1) : today()}
          max={checkIn ? addDays(checkIn, 30) : undefined} value={checkOut} disabled={!checkIn}
          onChange={(event) => onDates(checkIn, event.target.value)} /></label>
        <div className="sj-stay-guest-field"><span>Guests</span><StaySelect aria-label="Guests" value={guests}
          onChange={(event) => onGuests(Number(event.target.value))}>
          {Array.from({ length: capacity }, (_, index) => (
            <option key={index} value={index + 1}>{index + 1} {index === 0 ? 'guest' : 'guests'}</option>
          ))}
        </StaySelect></div>
      </div>
      {estimate && (
        <dl className="sj-stay-price-lines">
          <div><dt>{price} × {estimate.nights} {estimate.nights === 1 ? 'night' : 'nights'}</dt><dd>{money(estimate.subtotal)}</dd></div>
          <div><dt>Cleaning fee</dt><dd>{money(estimate.cleaning_fee)}</dd></div>
          <div><dt>Total before fees</dt><dd>{money(estimate.total_before_fees)}</dd></div>
        </dl>
      )}
      {preview && nights > 0 && (
        <p className="sj-stay-preview-total">{nights} {nights === 1 ? 'night' : 'nights'} selected. Fees and final pricing are unavailable in preview.</p>
      )}
      <button type="button" className="btn btn-primary sj-stay-reserve" disabled={preview || !canRequest}
        onClick={onRequest}>Request to book</button>
      {message && <p className="sj-stay-booking-note" aria-live="polite">{message}</p>}
      {preview && <p className="sj-stay-booking-note">Availability is unverified. Reservations are disabled in preview.</p>}
    </aside>
  )
}

export default function ListingExperience({ listing, photos, back, preview, actions, booking, availability, credits }) {
  const { title: storedTitle, city, state, rating, review_count: reviews, capacity, bedrooms, bathrooms, description, amenities, host } = listing
  const title = listingTitle(storedTitle)
  const hostName = host?.name
  return (
    <article className="sj-stay">
      <Link to={back} className="sj-stay-back">← Browse stays</Link>
      <header className="sj-stay-heading">
        <div>
          {preview && <span className="sj-stay-badge">Preview listing</span>}
          <h1>{title}</h1>
          <div className="sj-stay-meta">
            <span>{[city, state].filter(Boolean).join(', ')}</span>
            <span>{rating == null ? 'Not yet rated' : `★ ${rating} · ${reviews} ${reviews === 1 ? 'review' : 'reviews'}`}</span>
            <span>{capacity} {capacity === 1 ? 'guest' : 'guests'}</span>
          </div>
        </div>
        {actions}
      </header>
      <ListingGallery photos={photos} title={title} />
      <div className="sj-stay-layout">
        <div className="sj-stay-story">
          <section>
            <h2>About this stay</h2>
            <div className="sj-stay-facts"><span>{label(listing.property_type)}</span>
              <span>{bedrooms ? `${bedrooms} ${bedrooms === 1 ? 'bedroom' : 'bedrooms'}` : 'Studio'}</span>
              <span>{bathrooms} {Number(bathrooms) === 1 ? 'bath' : 'baths'}</span>
            </div>
            <p>{description}</p>
          </section>
          <section>
            <h2>What this place offers</h2>
            {amenities.length ? (
              <div className="sj-stay-amenities">
                {amenities.map((amenity) => <div key={amenity}><span aria-hidden="true">{amenityIcons[amenity] || '◇'}</span>{label(amenity)}</div>)}
              </div>
            ) : <p>No amenities listed.</p>}
          </section>
          <section className="sj-stay-host">
            <span className="sj-stay-host-avatar" aria-hidden="true">{hostName ? hostName[0].toUpperCase() : '⌂'}</span>
            <div><h2>{hostName ? `Hosted by ${hostName}` : 'Your host'}</h2>
              <p>{preview ? 'Host profile unavailable for this seed listing.'
                : host?.verification_status ? `Verification: ${label(host.verification_status)}` : 'Host profile details are unavailable.'}</p></div>
          </section>
          {availability}
          {credits && <a className="sj-stay-back" href={credits}>Photo credits</a>}
        </div>
        {booking}
      </div>
    </article>
  )
}
