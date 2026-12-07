# Messaging & Reviews Service Schema

Service port: `8131`

All responses use the shared envelope format:

```json
{
  "data": {},
  "meta": {
    "request_id": "...",
    "trace_id": "..."
  }
}
docs/complete-messaging-schema

## API Endpoints

### Threads

- `POST /api/v1/threads/open`
  - Creates or reuses a conversation thread.
  - Request fields: `property_id`, optional `guest_id`, optional `reservation_id`.
  - Response fields: `thread_id`, `property_id`, `guest_id`, `host_id`, `reservation_id`, `created_datetime`, `last_message_at`, and `unread_count`.

- `POST /api/v1/threads/get`
  - Request field: `thread_id`.
  - Returns thread, property, guest, host, reservation, and unread-count information.

- `POST /api/v1/threads/byUser`
  - Request fields: `unread_only`, `page`, and `page_size`.
  - Returns the authenticated user's threads with pagination.

### Messages

- `POST /api/v1/messages/list`
  - Request fields: `thread_id`, optional `before`, and `limit`.
  - Returns `message_id`, `thread_id`, `sender_id`, `receiver_id`, `timestamp`, `message_text`, and `delivery_status`.

- `POST /api/v1/messages/send`
  - Requires the `Idempotency-Key` header.
  - Request fields: `thread_id` and `message_text`.
  - Creates a message, updates the recipient's unread count, delivers the message through WebSocket, and publishes `message.sent`.

- `POST /api/v1/messages/markRead`
  - Request fields: `thread_id` and `up_to_message_id`.
  - Response fields: `thread_id`, `updated_count`, and `unread_count`.

### Reviews

- `POST /api/v1/reviews/create`
  - Request fields: `reservation_id`, `rating`, and `review_text`.
  - Requires an active review-eligibility record.
  - Response fields: `review_id`, `reservation_id`, `property_id`, `guest_id`, `host_id`, `rating`, `review_text`, `created_datetime`, `response_text`, and `responded_datetime`.
  - Publishes `review.created`.

- `POST /api/v1/reviews/get`
  - Request field: `review_id`.
  - Response fields: `review_id`, `property_id`, `guest_name`, `rating`, `review_text`, `created_datetime`, `response_text`, and `responded_datetime`.

## Kafka Events

Produced:

- `message.sent`
- `review.created`

Declared but not currently published:

- `message.read`
- `review.responded`

Consumed:

- `booking.approved`
- `booking.cancelled`

The `booking.approved` event creates a `review_eligibility` record. The `booking.cancelled` event removes the corresponding eligibility record.

## Common Errors

- `401 UNAUTHORIZED`
- `403 NOT_THREAD_PARTICIPANT`
- `403 THREAD_NOT_ALLOWED`
- `403 NOT_RESERVATION_GUEST`
- `404 THREAD_NOT_FOUND`
- `404 REVIEW_NOT_FOUND`
- `409 ALREADY_REVIEWED`
- `422 VALIDATION_ERROR`
- `503 SERVICE_UNAVAILABLE`

## Access and Validation

All protected endpoints require a Bearer JWT. Messaging endpoints verify that the authenticated user belongs to the requested thread. Reviews require a valid review ID, valid rating from 1 to 5, valid review text, and an eligible reservation.

# Messaging and Reviews service data store

**Owner:** Srija Taduri · **Store:** MongoDB (`airbnb_group1`)

## MongoDB collections

Document shapes and explicit indexes come from the [Messaging service implementation](../../backend/messaging-review-service/app/services/messaging.py). The [Booking event worker](../../backend/messaging-review-service/app/kafka/worker.py) maintains review eligibility. MongoDB creates these collections on use; the shared bootstrap script does not set up their business indexes.

| Collection | Identifiers and relationships | Stored fields and indexes |
|---|---|---|
| `threads` | Application ID `thread_id` is UUID4 hex. One thread per property and guest. Numeric `guest_id` and `host_id` identify the participants. A host-opened thread can reference a reservation. | `property_id`, `guest_id`, `host_id`, optional `reservation_id`, `created_datetime`, `last_message_at`, and `unread_count`. Thread creation ensures a unique compound index on `(property_id, guest_id)`. |
| `messages` | Application ID `message_id` is UUID4 hex. `thread_id` is a logical reference to a thread. `sender_id` and `receiver_id` are role-prefixed actor IDs. | `thread_id`, sender and receiver, `timestamp`, `message_text`, `delivery_status`, and `idempotency_key`. History filters by thread and sorts backward by timestamp. Send retries look up `(thread_id, sender_id, idempotency_key)`; the implementation does not declare a unique compound index for that lookup. |
| `reviews` | Application ID `review_id` is an ObjectId string generated separately from MongoDB's `_id`. `reservation_id`, `property_id`, `guest_id`, and `host_id` are logical references. | Reservation and participant IDs, `rating`, `review_text`, `created_datetime`, and nullable `response_text` and `responded_datetime`. The service checks for an existing review by reservation before insert; no unique reservation index is declared in this slice. |
| `review_eligibility` | `reservation_id` is the logical key for a Booking-derived projection. | `reservation_id`, `property_id`, `guest_id`, `host_id`, `check_in`, and `check_out`. The worker upserts on reservation ID for `booking.approved` and deletes matching eligibility for `booking.cancelled`. No secondary index is declared. |

All four collections have MongoDB's default `_id` index. References and ownership checks are enforced in service code. There is no separate Messaging idempotency collection in this implementation. Concurrent writes are not given a database uniqueness guarantee for review-per-reservation or message retries by the declared indexes.

A thread has many messages. One reservation can produce an eligibility document and at most one review through the normal sequential API path. Review creation requires the authenticated booking guest and rejects a future checkout date. A cancellation removes the eligibility projection; the worker does not delete an existing review. Review retrieval is by reference; the current API does not list reviews by property.
main
