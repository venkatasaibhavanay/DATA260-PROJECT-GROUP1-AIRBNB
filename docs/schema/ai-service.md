# Agentic AI service data model

The AI API runs on port 8141. Its recommendation workflow persists tasks in MongoDB and can reuse pending proposals through Redis.

## MongoDB

Collection: `ai_tasks`. The string task UUID is stored as `_id` and uses MongoDB's built-in unique index. The application uses `_id` for task lookups and guarded updates. The AI service code does not declare an additional collection index. The worker checks queued tasks against `deadline_at`.

| Fields | Purpose |
|---|---|
| `_id`, `trace_id`, `requester_id`, `request` | Identify the task, correlate its events, enforce requester access, and retain the original search |
| `status`, `authorized`, `phase`, `transitions` | Record workflow and authorization state |
| `debate_messages`, `votes`, `plan`, `reflection`, `errors` | Retain candidate snapshots and debate evidence for review and trace analysis |
| `proposal`, `decision`, `cache_selection` | Retain the proposal, human review decision, and selected cached proposal when applicable |
| `created_at`, `updated_at`, `deadline_at` | Track lifecycle timing and expiration of queued work |

Kafka events carry task and trace IDs. The service guards duplicate debate writes by event idempotency key. Human decisions reference the proposal event ID and are recorded against the pending task.

## Redis

The recommendation cache hashes normalized guest requirements with a candidate snapshot fingerprint and logic version. The default TTL is 300 seconds. Entries contain reusable recommendation data. The task still requires human approval after a hit, and a Redis failure falls back to debate.
