# Agentic AI & Recommendations Service

**Owner:** Angela Wai
**Port:** 8141 (env `AI_SERVICE_PORT`)
**Swagger:** http://localhost:8141/docs
**Dependencies:** MongoDB, Redis, Kafka, and MySQL for live guest inventory

Agentic AI workflows and recommendations coordinated through Kafka.

## Run

```bash
./scripts/start-service.sh ai-service   # from the repository root
```

## Test

```bash
./scripts/run-tests.sh ai-service
```

## Guest and reviewer workflows

Guests submit to `POST /api/v1/ai/requests`. The worker reads live property
inventory and runs the debate, ranking, and reflection checks. MongoDB records
the approved status, authorization, and proposal in one guarded update. A
successful guest task publishes an `ai.results` event with
`authorization_source: automatic`, using a stable event ID and idempotency
key across retries. It never publishes an `ai.decisions` event for automatic
authorization.

Admins can explicitly start a human-reviewed task with
`POST /api/v1/ai/review-requests`. This flow can use the configured benchmark
pool. Approval, revision, and rejection still require an admin decision.
Guest and admin requests share the existing read endpoint and keep its
ownership and role checks.

Existing tasks without a review mode keep their original behavior. Guests can
accept their own earlier pending proposals as-is, or submit a new request for
automatic authorization. Explicit manual-review requests remain admin-only.
Existing saved results and decisions need no data migration. For a
rolling deployment, update the worker and verify it is running the new image
before sending new guest requests to the updated API. Then release the frontend.
Both AWS configurations already route the new admin path through the AI
service and supply MySQL access to the worker.

## Recommendation cache

The cache is off by default. Run the AI worker with
`AI_RECOMMENDATION_CACHE_ENABLED=true` to enable it. The default TTL is 300 seconds
and can be overridden with `AI_RECOMMENDATION_CACHE_TTL_SECONDS`.

Submit the same guest requirements twice, waiting for the first task to settle
before submitting the second. A valid first result has `cache_status: miss` and
a debate transcript. The second should have `cache_status: hit`, a fresh task
and trace ID, and its own automatic authorization. The `cache_source_trace_id`
identifies the source debate. Older cache entries without reflection evidence
are treated as misses for automatic guest requests.

Changing the request or candidate snapshot should produce a miss. An unavailable
Redis falls back to normal processing and logs a cache warning. A miss marker
also covers this fallback. The version and snapshot fingerprint protect the
cache from changed logic or inputs, provided the input snapshot itself is fresh.
Bump `CACHE_LOGIC_VERSION` when the recommendation policy changes.

Run the focused tests from the repository root with the AI service and
repository root on `PYTHONPATH`:

```text
python -m pytest -q backend/ai-service/tests/test_recommendation_cache.py
```

## Layout

| Folder | Put here |
|---|---|
| `app/routes/` | FastAPI routers (thin HTTP layer) |
| `app/schemas/` | Pydantic request/response models |
| `app/services/` | Business logic |
| `app/models/` | SQLAlchemy models / document shapes |
| `app/database/` | Connection helpers |
| `app/kafka/` | Topic usage, producers, consumers |
| `tests/` | pytest tests |
