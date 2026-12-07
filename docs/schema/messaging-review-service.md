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