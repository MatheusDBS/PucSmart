"""Testes da fundação: saúde, vínculo aluno↔disciplina, parâmetros."""


def test_health(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["data_backend"] == "local"


def test_student_disciplines(client):
    r = client.get("/api/students/20260002/disciplines")
    assert r.status_code == 200
    assert [d["discipline_id"] for d in r.json()] == ["DP-6A"]


def test_ra_keeps_leading_zero(client):
    assert client.get("/api/students/00260004").json()["ra"] == "00260004"


def test_unknown_ra(client):
    assert client.get("/api/students/99999999/disciplines").status_code == 404


def test_other_discipline_forbidden(client):
    assert client.get("/api/disciplines/BD-4B", params={"ra": "20260002"}).status_code == 403
    assert client.get("/api/disciplines/BD-4B/materials", params={"ra": "20260002"}).status_code == 403


def test_discipline_outcomes(client):
    d = client.get("/api/disciplines/DP-6A", params={"ra": "20260001"}).json()
    assert [o["outcome_id"] for o in d["outcomes"]] == ["RA1", "RA2"]


def test_settings_roundtrip(client):
    assert client.get("/api/disciplines/DP-6A/settings").json()["difficulty"] == "intermediario"
    body = {"difficulty": "avancado", "assessment_topics": [" Observer ", ""], "question_count": 10}
    r = client.put("/api/disciplines/DP-6A/settings", json=body)
    assert r.status_code == 200
    assert r.json()["assessment_topics"] == ["Observer"]
    assert client.get("/api/disciplines/DP-6A/settings").json()["question_count"] == 10
    assert client.get("/api/disciplines/DP-6A").json()["assessment_topics"] == ["Observer"]


def test_settings_validation(client):
    assert client.put("/api/disciplines/DP-6A/settings", json={"difficulty": "xyz"}).status_code == 422


def test_unknown_api_route_is_404_not_spa(client):
    assert client.get("/api/nao-existe").status_code == 404
