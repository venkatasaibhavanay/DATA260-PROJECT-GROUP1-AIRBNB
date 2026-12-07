import listings from './property-preview.json' with { type: 'json' }

// Public projection of database/seed/properties.json, with the matching
// assets and credits from backend/property-service/media/pool.
export const featuredPreview = listings.slice(0, 6)
export const getPreviewListing = (id) => listings.find((listing) => String(listing.property_id) === id)
export const previewPhoto = (key) => `/property-preview/${key}`

export function previewPrice(listing) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: listing.currency,
  }).format(Number(listing.nightly_price))
}

export function searchPreview(filters) {
  const city = filters.location?.trim().toLowerCase()
  const keyword = filters.q?.trim().toLowerCase()
  const matching = listings.filter((listing) => (
    (!city || listing.city.toLowerCase() === city)
    && (!keyword || `${listing.title} ${listing.description}`.toLowerCase().includes(keyword))
    && (!filters.guests || listing.capacity >= filters.guests)
    && (!filters.price_min || Number(listing.nightly_price) >= Number(filters.price_min))
    && (!filters.price_max || Number(listing.nightly_price) <= Number(filters.price_max))
    && (!filters.min_rating || (listing.rating != null && Number(listing.rating) >= filters.min_rating))
    && (!filters.property_types?.length || filters.property_types.includes(listing.property_type))
    && (!filters.amenities?.length || filters.amenities.every((amenity) => listing.amenities.includes(amenity)))
  ))

  if (filters.sort === 'price_asc' || filters.sort === 'price_desc') {
    const direction = filters.sort === 'price_asc' ? 1 : -1
    matching.sort((a, b) => direction * (Number(a.nightly_price) - Number(b.nightly_price)))
  } else {
    matching.sort((a, b) => Number(b.rating ?? -1) - Number(a.rating ?? -1) || b.review_count - a.review_count)
  }

  // Seed blocks do not represent current availability. Date filters stay in
  // the URL for live search and are intentionally not applied here.
  const pageSize = filters.page_size
  const totalPages = Math.ceil(matching.length / pageSize)
  const requested = Number.isSafeInteger(filters.page) ? filters.page : 1
  const page = Math.max(1, Math.min(requested, totalPages))
  return {
    items: matching.slice((page - 1) * pageSize, page * pageSize),
    total: matching.length,
    page,
    total_pages: totalPages,
  }
}
