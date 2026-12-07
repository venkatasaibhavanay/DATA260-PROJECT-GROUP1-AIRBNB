import pytest
from fastapi.testclient import TestClient
from pymysql.err import OperationalError as MySQLError
from sqlalchemy.exc import OperationalError

from app.main import app
from app.repositories import users

ORIGIN = "http://127.0.0.1:5101"
COMMON = {"email": "signup-probe@example.com", "password": "DisposableProbe62!"}


@pytest.mark.parametrize(("kind", "repository_method", "fields"), [
    ("guests", "get_guest_by_email", {"first_name": "Test", "last_name": "Guest", "location": "San Jose, CA"}),
    ("hosts", "get_host_by_email", {"name": "Test Host"}),
])
def test_database_outage_returns_readable_503(monkeypatch, kind, repository_method, fields):
    def unavailable(*_):
        raise OperationalError(None, None, MySQLError(2003, "connection refused"))

    monkeypatch.setattr(users, repository_method, unavailable)
    with TestClient(app) as client:
        response = client.post(f"/api/v1/{kind}/create", json={**COMMON, **fields}, headers={"Origin": ORIGIN})

    assert response.status_code == 503
    assert response.headers["access-control-allow-origin"] == ORIGIN
    assert response.json()["error"]["code"] == "DATABASE_UNAVAILABLE"
    assert "connection refused" not in response.text


def test_unexpected_signup_error_keeps_cors(monkeypatch):
    def unexpected(*_):
        raise RuntimeError("internal detail")

    monkeypatch.setattr(users, "get_host_by_email", unexpected)
    with TestClient(app) as client:
        response = client.post("/api/v1/hosts/create", json={**COMMON, "name": "Test Host"},
                               headers={"Origin": ORIGIN})

    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == ORIGIN
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "internal detail" not in response.text
