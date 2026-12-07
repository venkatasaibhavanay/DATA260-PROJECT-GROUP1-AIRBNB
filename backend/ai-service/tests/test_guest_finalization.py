from datetime import date, timedelta
from uuid import uuid4

import mongomock
import pytest
from fastapi.testclient import TestClient
from pymongo.errors import AutoReconnect

from app.kafka import recommendation_worker as worker_module
from app.main import app
from app.models.recommendation_store import RecommendationStore, utc_now
from app.routes import recommendations as routes
from app.schemas.recommendations import RecommendationRequest, ReviewMode
from shared.auth import create_access_token, jwt_auth
from shared.kafka.consumer import PermanentError, TransientError
from shared.kafka.envelope import new_event
from tests.test_recommendation_cache import EventQueue, FakeRedis

PATH = "/api/v1/ai"


@pytest.fixture
def flow(monkeypatch):
    store = RecommendationStore(mongomock.MongoClient().test.ai_tasks)
    queue = EventQueue()
    monkeypatch.setattr(jwt_auth, "is_revoked", lambda _: False)
    monkeypatch.setattr(routes, "publish", lambda event: queue.publish(
        event.event_type, event, key=event.trace_id
    ))
    monkeypatch.setattr(worker_module.settings, "ai_recommendation_cache_enabled", False)

    def catalogue(requirements):
        return [{**listing, "property_id": str(index)}
                for index, listing in enumerate(worker_module.fixture(requirements), 101)]

    monkeypatch.setattr(worker_module, "live_candidates", catalogue)
    worker = worker_module.RecommendationWorker(store, queue)
    app.dependency_overrides[routes.get_store] = lambda: store
    try:
        with TestClient(app) as client:
            yield client, store, queue, worker
    finally:
        app.dependency_overrides.pop(routes.get_store)


def headers(user="1001", role="guest"):
    return {"Authorization": "Bearer " + create_access_token(user, role)}


def body():
    today = date.today()
    return {
        "text": "A stay in San Jose for two people, under $250 per night, with parking and a kitchen.",
        "check_in": (today + timedelta(days=7)).isoformat(),
        "check_out": (today + timedelta(days=9)).isoformat(),
    }


def submit(client, *, manual=False):
    response = client.post(
        PATH + ("/review-requests" if manual else "/requests"), json=body(),
        headers=headers("7", "admin") if manual else headers(),
    )
    assert response.status_code == 202, response.text
    return response.json()["data"]["task_id"]


def drain(worker, queue):
    events = []
    while queue.events:
        event = queue.events.popleft()
        events.append(event)
        worker.handle(event)
    return events


def status(client, task_id):
    response = client.get(f"{PATH}/requests/{task_id}", headers=headers())
    assert response.status_code == 200
    return response.json()["data"]


def test_guest_http_to_kafka_handlers_to_store(flow):
    client, store, queue, worker = flow
    task_id = submit(client)
    assert status(client, task_id)["status"] == "queued"
    events = drain(worker, queue)
    result = status(client, task_id)
    assert result["status"] == "approved" and result["authorized"] is True
    assert result["authorization_source"] == "automatic" and result["decision"] is None
    assert result["proposal"]["payload"]["recommended_property"].isdecimal()
    assert name_set(events) >= {"ai.parsed", "debate.round.0", "debate.round.1", "debate.round.2"}
    assert "ai.decisions" not in name_set(events)
    final = events[-1]
    assert final.payload["approved_property"] == result["proposal"]["payload"]["recommended_property"]
    assert final.payload["authorization_source"] == "automatic"
    assert final.trace_id == result["trace_id"]
    assert store.get_task(task_id)["automatic_result"]["published"] is True


def name_set(events):
    return {event.event_type for event in events}


def test_zero_matches(flow, monkeypatch):
    client, _, queue, worker = flow
    monkeypatch.setattr(worker_module, "live_candidates", lambda _: [])
    task_id = submit(client)
    drain(worker, queue)
    result = status(client, task_id)
    assert result["status"] == "no_match" and not result["authorized"]
    assert not result["proposal"]["payload"]["recommended_property"]


def test_reflection_rejection(flow, monkeypatch):
    client, _, queue, worker = flow
    monkeypatch.setattr(worker_module, "reflect_on_result", lambda *_: {"decision": "reject"})
    task_id = submit(client)
    drain(worker, queue)
    result = status(client, task_id)
    assert result["status"] == "failed" and not result["authorized"]
    assert result["proposal"]["payload"]["recommended_property"] is None


def test_ownership_manual_access_and_legacy_compatibility(flow):
    client, store, queue, worker = flow
    task_id = submit(client)
    drain(worker, queue)
    result = status(client, task_id)
    endpoint = f"{PATH}/requests/{task_id}"
    assert client.get(endpoint, headers=headers("1002")).status_code == 404
    assert client.get(endpoint, headers=headers("2001", "host")).status_code == 403
    assert client.get(endpoint).status_code == 401
    approval = {
        "proposal_event_id": result["proposal"]["event_id"], "decision": "approved", "reason": "Test",
    }
    assert client.post(endpoint + "/decision", json=approval, headers=headers()).status_code == 403
    assert client.post(endpoint + "/decision", json=approval, headers=headers("7", "admin")).status_code == 409
    assert client.post(PATH + "/review-requests", json=body(), headers=headers()).status_code == 403

    manual_id = submit(client, manual=True)
    drain(worker, queue)
    admin = headers("7", "admin")
    manual_endpoint = f"{PATH}/requests/{manual_id}"
    manual = client.get(manual_endpoint, headers=admin).json()["data"]
    assert manual["status"] == "pending_review" and not manual["authorized"]
    assert client.get(manual_endpoint, headers=headers()).status_code == 404
    # A legacy document has no mode marker and keeps its original review path.
    store.tasks.update_one({"_id": manual_id}, {"$unset": {"review_mode": ""}})
    approval["proposal_event_id"] = manual["proposal"]["event_id"]
    assert client.post(manual_endpoint + "/decision", json=approval, headers=admin).status_code == 202
    assert "ai.decisions" in name_set(drain(worker, queue))
    assert client.get(manual_endpoint, headers=admin).json()["data"]["status"] == "approved"


def test_timeout_and_forged_events_do_not_authorize(flow):
    client, store, queue, worker = flow
    task_id = submit(client)
    while queue.events[0].event_type != "ai.results":
        worker.handle(queue.events.popleft())
    initial = queue.events.popleft()
    forged = initial.model_copy(update={"actor_id": "guest:1002"})
    with pytest.raises(PermanentError):
        worker.handle(forged)
    assert status(client, task_id)["status"] == "queued"
    store.tasks.update_one({"_id": task_id}, {"$set": {"deadline_at": utc_now() - timedelta(seconds=1)}})
    worker.handle(initial)
    store.expire_tasks()
    assert status(client, task_id)["status"] == "timed_out"
    assert not status(client, task_id)["authorized"]
    worker.handle(initial)
    assert not queue.events


def test_duplicate_delivery_and_ack_loss_reuse_final_event(flow, monkeypatch):
    client, store, queue, worker = flow
    task_id = submit(client)
    while queue.events[0].event_type != "ai.results":
        worker.handle(queue.events.popleft())
    initial = queue.events.popleft()

    def unavailable(*_):
        raise AutoReconnect("checkpoint unavailable")

    original = store.mark_automatic_result_published
    monkeypatch.setattr(store, "mark_automatic_result_published", unavailable)
    with pytest.raises(TransientError):
        worker.handle(initial)
    first = queue.events.popleft()
    monkeypatch.setattr(store, "mark_automatic_result_published", original)
    worker.handle(initial)
    replay = queue.events.popleft()
    assert first.model_dump() == replay.model_dump()
    worker.handle(initial.model_copy(update={"event_id": str(uuid4())}))
    assert not queue.events
    assert [row["phase"] for row in store.get_task(task_id)["transitions"]].count("approved") == 1


def test_cache_hit_keeps_reflection_and_skips_debate(flow, monkeypatch):
    client, _, queue, worker = flow
    redis = FakeRedis()
    monkeypatch.setattr(worker_module.settings, "ai_recommendation_cache_enabled", True)
    monkeypatch.setattr(worker_module, "get_redis", lambda: redis)
    first = submit(client)
    assert "debate.round.2" in name_set(drain(worker, queue))
    second = submit(client)
    assert [event.event_type for event in drain(worker, queue)] == ["ai.requests", "ai.results", "ai.results"]
    result = status(client, second)
    assert result["status"] == "approved" and result["authorized"]
    assert result["proposal"]["payload"]["cache_source_trace_id"] == status(client, first)["trace_id"]


def test_clarification_is_not_authorized(flow):
    client, store, queue, worker = flow
    task_id = uuid4()
    request = RecommendationRequest.model_validate({**body(), "text": "Somewhere nice"})
    store.create_task(task_id, "clarification", "guest:1001", request, review_mode=ReviewMode.AUTOMATIC)
    worker.handle(new_event(
        "ai.requests", source_service="ai-service", actor_id="guest:1001", entity_type="ai_task",
        entity_id=str(task_id), trace_id="clarification",
    ))
    drain(worker, queue)
    result = status(client, task_id)
    assert result["status"] == "needs_clarification" and not result["authorized"]


def test_reflection_cannot_authorize_a_different_ranked_listing(flow):
    client, _, queue, worker = flow
    task_id = submit(client)
    while queue.events[0].event_type != "ai.results":
        worker.handle(queue.events.popleft())
    initial = queue.events.popleft()
    changed = initial.model_copy(update={"payload": {
        **initial.payload, "recommended_property": "999",
        "ranked_property_ids": [*initial.payload["ranked_property_ids"], "999"],
    }})
    worker.handle(changed)
    worker.handle(initial)
    result = status(client, task_id)
    assert result["status"] == "failed" and not result["authorized"]
    assert result["proposal"] is None and not queue.events


def test_legacy_guest_may_accept_only_own_proposal_as_is(flow):
    client, store, queue, worker = flow
    task_id = submit(client)
    store.tasks.update_one({"_id": task_id}, {"$unset": {"review_mode": ""}})
    drain(worker, queue)
    result = status(client, task_id)
    assert result["status"] == "pending_review" and result["can_self_approve"]
    endpoint = f"{PATH}/requests/{task_id}/decision"
    body = {"proposal_event_id": result["proposal"]["event_id"], "decision": "approved", "reason": "Accepted"}
    assert client.post(endpoint, json=body, headers=headers("1002")).status_code == 404
    assert client.post(endpoint, json={**body, "decision": "rejected"}, headers=headers()).status_code == 403
    assert client.post(endpoint, json={**body, "edited_property_id": "101"}, headers=headers()).status_code == 403
    assert client.post(endpoint, json=body, headers=headers()).status_code == 202
    drain(worker, queue)
    assert status(client, task_id)["authorized"] is True
