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