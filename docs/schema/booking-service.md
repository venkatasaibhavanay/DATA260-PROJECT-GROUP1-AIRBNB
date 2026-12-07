# Booking and Reservations service data store

**Owner:** Venkata Sai Bhavana Yarrapragada · **Store:** MySQL (`airbnb_group1`)

**Creation scripts:** [04](../../database/mysql/04_bookings.sql), [05](../../database/mysql/05_booking_outbox.sql), [06](../../database/mysql/06_booking_request_intents.sql), and [07](../../database/mysql/07_booking_deletion_fences.sql)

## MySQL tables

| Table | Primary key and relationships | Constraints and indexes | Important fields |
|---|---|---|---|
| `reservations` | `reservation_id`, a UUID string. Property, guest and host IDs are logical references. | Indexes on `check_in`, `check_out`, `guest_id`, `host_id`, `property_id`, and `status`. Checks enforce 1–30 nights, at least one guest, and USD. | Stay dates, guest count and message, booking time, status, price components, cancellation metadata, trace ID and timestamps. Host and price fields can be unset during processing. |
| `reservation_nights` | Composite `(reservation_id, night_date)`; `reservation_id` references `reservations`. | `uq_reservation_nights_property_date` uniquely constrains `(property_id, night_date)`. | A row for each held night from check-in through the night before checkout. |
| `reservation_status_history` | Auto-increment `id`; `reservation_id` references `reservations`. | Index on `(reservation_id, timestamp)`. | Previous and new status, actor, trace, timestamp, and optional reason. The first transition has no previous status. |
| `property_locks` | `property_id`; logical reference to a Property row. | Primary key supplies a single row to lock per property. | Creation timestamp. |
| `idempotency_keys` | `idempotency_key`, globally unique within this table. | Index on `expires_at`. | Actor, request hash, recorded HTTP status and JSON response, and creation and expiry times. |
| `booking_processed_events` | Composite `(consumer_group, idempotency_key)`. | Primary key deduplicates processing within each consumer group. | Processing timestamp. |
| `booking_outbox` | Auto-increment `id`; logical `property_id` routes ordering and Kafka partitioning. | Unique `event_key`; indexes on `(published_at, next_attempt_at, id)` and `(property_id, published_at, id)`. | Envelope JSON, creation and retry times, attempts, publication timestamp, and last error. |
| `booking_request_intents` | `reservation_id`; logical link only. | Index on `property_id`. | Request digest, property ID, trace ID, preparation time, and nullable host snapshot added by migration 07. |
| `booking_deletion_fences` | Composite `(entity_type, entity_id)`; logical guest or property identity. | Composite primary key. | Optional deletion timestamp and host snapshot. A missing timestamp permits a fence row to act as a lock before deletion. |

Only the two explicit reservation foreign keys are enforced across the listed tables. Receipts, fences, outbox entries, and cross-service IDs have their own lifecycles.

## Concurrency and event delivery

The request API commits an authorization receipt before publishing `booking.requested`. The receipt allows the worker to validate or recover an accepted request independently of the HTTP transaction. Workers also check deletion fences and deduplicate Kafka work through the processed-events table.

Before inserting nightly holds, Booking locks its `property_locks` row and obtains a shared lock on the Property-owned listing row in the same MySQL transaction. Property's availability version update takes an exclusive lock on that row, and the host-block write checks authoritative `reservation_nights`. Booking checks host blocks under the same protocol. The unique nightly constraint is the final database guard for overlapping reservations. Property's Kafka availability projection can still lag the committed hold. The concurrency tests exercise both winning orders.

Worker outcomes and later lifecycle mutations commit their reservation changes, history and outbox entries together. The outbox dispatcher selects a ready entry whose property has no earlier unpublished entry, locks it with `SKIP LOCKED`, publishes, and records delivery or retry metadata. If Kafka accepts the record before the publication marker commits, a retry can publish again. Consumers must deduplicate; the design provides at-least-once delivery rather than exactly-once broker publication.
