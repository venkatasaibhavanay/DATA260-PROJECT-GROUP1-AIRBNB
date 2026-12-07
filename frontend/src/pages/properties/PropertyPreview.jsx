import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { getPreviewListing, previewPhoto, previewPrice } from '../../data/propertyPreview.js'
import { nightsBetween, validateStay } from '../bookings/bookingDomain.js'
import ListingExperience, { StayBookingPanel } from './ListingExperience.jsx'

export function PreviewCards({ listings }) {
  const location = useLocation()
  return (
    <div className="sj-listings">
      {listings.map((listing) => (
        <Link className="sj-listing" key={listing.property_id} to={`/properties/preview/${listing.property_id}`}
          state={{ from: location.pathname + location.search }}>
          <div className="sj-listing-media">
            <img src={previewPhoto(listing.photos[0])} alt={listing.title} loading="lazy" />
            <span className="sj-rating">Preview</span>
          </div>
          <div className="sj-listing-info">
            <div><strong>{listing.title}</strong><small>{listing.city}, {listing.state} · {listing.capacity} guests</small></div>
            <span className="sj-price"><b>{previewPrice(listing)}</b><small>/ night</small></span>
          </div>
        </Link>
      ))}
    </div>
  )
}

export default function PropertyPreview() {
  const { id } = useParams()
  const { state } = useLocation()
  const listing = getPreviewListing(id)
  const back = state?.from?.startsWith('/properties?') ? state.from : '/properties'
  if (!listing) {
    return <section className="card sj-preview-detail"><h1>Preview listing not found</h1><Link to={back}>Browse stays</Link></section>
  }
  return <PreviewStay key={id} listing={listing} back={back} />
}

function PreviewStay({ listing, back }) {
  const [[checkIn, checkOut], setDates] = useState(['', ''])
  const [guests, setGuests] = useState(1)
  const invalid = checkIn && checkOut
    ? validateStay({ checkIn, checkOut, guests, capacity: listing.capacity }) : ''
  return (
    <ListingExperience listing={listing} photos={listing.photos.map(previewPhoto)} back={back} preview
      credits="/property-preview/CREDITS.md"
      booking={<StayBookingPanel preview price={previewPrice(listing)} capacity={listing.capacity}
        checkIn={checkIn} checkOut={checkOut} guests={guests}
        onDates={(start, end) => setDates([start, end])} onGuests={setGuests}
        nights={invalid ? 0 : nightsBetween(checkIn, checkOut)} message={invalid} />} />
  )
}
