import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import preview from './property-preview.json' with { type: 'json' }
import { featuredPreview, getPreviewListing, searchPreview } from './propertyPreview.js'

test('preview records have local photos and omit addresses, hosts, and availability', () => {
  assert.equal(preview.length, 230)
  for (const listing of preview) {
    assert.ok(listing.city && Number(listing.nightly_price) > 0 && listing.photos.length)
    assert.ok(listing.photos.every((key) => existsSync(new URL(`../../public/property-preview/${key}`, import.meta.url))))
    assert.ok(!('address' in listing || 'host_id' in listing || 'availability_blocks' in listing))
  }
  assert.deepEqual(getPreviewListing(String(featuredPreview[0].property_id)), featuredPreview[0])
  assert.equal(getPreviewListing('missing'), undefined)
})

test('preview filters and sorts sample listings without making availability claims', () => {
  const filters = { location: 'San Jose', guests: 2, sort: 'price_asc', page: 1, page_size: 12 }
  const result = searchPreview(filters)
  assert.ok(result.total > 0)
  assert.ok(result.items.every((listing) => listing.city === 'San Jose' && listing.capacity >= 2))
  const prices = result.items.map((listing) => Number(listing.nightly_price))
  assert.deepEqual(prices, [...prices].sort((a, b) => a - b))
  assert.deepEqual(searchPreview({ ...filters, check_in: '2030-01-01', check_out: '2030-01-03' }), result)
})
