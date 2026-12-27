import random

import pytest
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)
AUTH = {"authorization": "Bearer test-token"}


@pytest.fixture(autouse=True)
def token(monkeypatch):
    monkeypatch.setenv("AI_ENGINE_TOKEN", "test-token")


def history(n):
    r = random.Random(1)
    return [
        {"category": r.choice(["GARBAGE", "ROAD_DAMAGE"]), "severity": s, "hours": {"LOW": 200, "HIGH": 40}[s] + r.random() * 20}
        for s in (r.choice(["LOW", "HIGH"]) for _ in range(n))
    ]


def test_learns_severity_and_beats_the_baseline():
    q = [{"category": "GARBAGE", "severity": "LOW"}, {"category": "GARBAGE", "severity": "HIGH"}, {"category": "NEW", "severity": "HIGH"}]
    r = client.post("/v1/resolution-time", json={"history": history(300), "queries": q}, headers=AUTH)
    assert r.status_code == 200
    body = r.json()
    low, high, _ = body["predictions"]
    assert low > 150 and high < 90
    assert body["evaluation"]["maeHours"] < body["evaluation"]["baselineMaeHours"]
    assert body["evaluation"]["testSize"] == 60


def test_refuses_thin_history_and_bad_input():
    assert client.post("/v1/resolution-time", json={"history": history(10), "queries": []}, headers=AUTH).status_code == 422
    bad = [{"category": "GARBAGE", "severity": "LOW", "hours": -1}]
    assert client.post("/v1/resolution-time", json={"history": bad, "queries": []}, headers=AUTH).status_code == 422


def test_requires_the_token(monkeypatch):
    body = {"history": [], "queries": []}
    assert client.post("/v1/resolution-time", json=body).status_code == 401
    monkeypatch.delenv("AI_ENGINE_TOKEN")
    assert client.post("/v1/resolution-time", json=body, headers={"authorization": "Bearer "}).status_code == 401
    assert client.get("/health").status_code == 200
