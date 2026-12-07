"""Read the current Property catalogue and inventory for a recommendation."""
from collections import defaultdict
from datetime import timedelta
from functools import lru_cache

from sqlalchemy import create_engine, text

from app.config import settings


@lru_cache(maxsize=1)
def engine():
    return create_engine(settings.mysql_url, pool_pre_ping=True)


def live_candidates(requirements):
    start, end = requirements.check_in, requirements.check_out
    parameters = {
        "city": requirements.city,
        "guests": requirements.guests,
        "budget": requirements.nightly_price_ceiling,
        "start": start,
        "end": end,
    }
    nights = [(start + timedelta(days=offset)).isoformat() for offset in range((end - start).days)]
    with engine().connect() as connection:
        rows = connection.execute(text("""
            SELECT p.property_id, p.city, p.capacity, p.nightly_price, p.rating, a.amenity
            FROM properties p LEFT JOIN property_amenities a ON a.property_id = p.property_id
            WHERE p.status = 'active' AND p.city = :city
              AND p.capacity >= :guests AND p.nightly_price < :budget
              AND NOT EXISTS (
                SELECT 1 FROM availability_blocks b WHERE b.property_id = p.property_id
                AND b.start_date < :end AND b.end_date > :start
              )
              AND NOT EXISTS (
                SELECT 1 FROM reservation_nights n WHERE n.property_id = p.property_id
                AND n.night_date >= :start AND n.night_date < :end
              )
            ORDER BY p.property_id, a.amenity
        """), parameters).mappings()
        listings, amenities = {}, defaultdict(list)
        for row in rows:
            property_id = str(row["property_id"])
            listings.setdefault(property_id, {
                "property_id": property_id,
                "city": row["city"],
                "capacity": row["capacity"],
                "nightly_price": str(row["nightly_price"]),
                "rating": str(row["rating"]) if row["rating"] is not None else None,
                "available_nights": nights,
                "evidence": [],
            })
            if row["amenity"] is not None:
                amenities[property_id].append(row["amenity"])
    return [dict(listing, amenities=amenities[property_id]) for property_id, listing in listings.items()]
