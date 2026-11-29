"""Fluxo P0: upload → chunks → simulado (Gemini simulado SÓ no teste) → resposta → submissão → indicadores → API."""

import pytest

from app.services import gemini_tasks
from app.services.gemini_tasks import GenQuestion, GenQuiz
from tests.conftest import OBSERVER, STRATEGY, make_pdf

PROF = "DP-6A"


def upload(client, files, outcome="RA2"):
    return client.post(f"/api/disciplines/{PROF}/materials", data={"outcome_id": outcome},
                       files=[("files", (name, data, "application/pdf")) for name, data in files])


@pytest.fixture()
def material(client):
    r = upload(client, [("Aula_04_Observer.pdf", make_pdf([OBSERVER, STRATEGY, ""]))])
    assert r.status_code == 201, r.text
    return r.json()[0]


@pytest.fixture()
def fake_gemini(monkeypatch):
    """Substitui a chamada ao Gemini por uma resposta determinística que cita os chunks recebidos."""
    calls = {}

    def fake(*, chunks, existing_topics, n, **kw):
        calls.update(existing=existing_topics, n=n, chunk_ids=[c["chunk_id"] for c in chunks])
        obs = next(c for c in chunks if "Observer" in c["text"])
        stg = next(c for c in chunks if "Strategy" in c["text"])
        q = lambda topic, cid, correct: GenQuestion(  # noqa: E731
            topic=topic, statement=f"Pergunta sobre {topic}?", options=["w", "x", "y", "z"],
            correct_index=correct, explanation="Conforme o material.", chunk_ids=[cid])
        return GenQuiz(questions=[
            q("Observer", obs["chunk_id"], 1),
            q("Padrão Observer", obs["chunk_id"], 2),        # deve cair no MESMO tópico
            q("Strategy", stg["chunk_id"], 0),
            q("Inventado", "DOC_FAKE-P01-C01", 0),            # chunk inexistente → descartada
            GenQuestion(topic="X", statement="?", options=["a", "a", "b", "c"], correct_index=0,
                        explanation="e", chunk_ids=[obs["chunk_id"]]),  # alternativas repetidas → descartada
        ])

    monkeypatch.setattr(gemini_tasks, "generate_quiz_questions", fake)
    return calls


# --------------------------------------------------------------------------- materiais

def test_upload_extracts_pages_and_chunks(client, material):
    assert material["processing_status"] == "ready"
    assert material["page_count"] == 3 and material["chunk_count"] == 2
    lst = client.get(f"/api/disciplines/{PROF}/materials", params={"ra": "20260001"}).json()
    assert lst[0]["material_id"] == material["material_id"]
    outs = client.get(f"/api/disciplines/{PROF}/outcomes").json()
    assert {o["outcome_id"]: o["material_count"] for o in outs} == {"RA1": 0, "RA2": 1}


def test_invalid_pdf_rejected(client):
    assert upload(client, [("a.pdf", b"not a pdf")]).status_code == 400
    assert upload(client, [("a.txt", make_pdf(["oi"]))]).status_code == 400


def test_unknown_outcome_rejected(client):
    assert upload(client, [("a.pdf", make_pdf([OBSERVER]))], outcome="RA9").status_code == 400


def test_pdf_without_text(client):
    r = upload(client, [("scan.pdf", make_pdf(["", ""]))])
    assert r.json()[0]["processing_status"] == "no_text"


def test_view_requires_enrollment(client, material):
    mid = material["material_id"]
    r = client.get(f"/api/materials/{mid}/view", params={"ra": "20260001"})
    assert r.status_code == 200 and r.content.startswith(b"%PDF")
    assert client.get(f"/api/materials/{mid}/view", params={"ra": "00260004"}).status_code == 403


def test_delete_material_removes_chunks(client, material):
    mid = material["material_id"]
    assert client.delete(f"/api/disciplines/{PROF}/materials/{mid}").status_code == 204
    assert client.get(f"/api/disciplines/{PROF}/materials").json() == []
    assert client.post("/api/ai/quiz", json={"discipline_id": PROF}).status_code == 400
    assert client.delete(f"/api/disciplines/BD-4B/materials/{mid}").status_code == 404


def test_rag_isolated_by_discipline(client, material):
    from app.services import rag
    assert rag.search(PROF, "observadores notifica update")
    assert rag.search("BD-4B", "observadores notifica update") == []


# --------------------------------------------------------------------------- simulado

def test_quiz_generation_validates_output(client, material, fake_gemini):
    r = client.post("/api/ai/quiz", json={"discipline_id": PROF, "outcome_id": "RA2", "question_count": 5})
    assert r.status_code == 200, r.text
    quiz = r.json()
    assert len(quiz["questions"]) == 3  # 2 descartadas
    assert "correct_option" not in str(quiz) and "explanation" not in str(quiz)
    topics = {q["topic_id"] for q in quiz["questions"]}
    assert len(topics) == 2  # "Observer" e "Padrão Observer" unificados
    assert quiz["created_by"] == "professor"


def test_generation_uses_saved_rules(client, material, fake_gemini):
    """O professor gera sem enviar regras: o backend aplica as regras SALVAS da disciplina."""
    client.put(f"/api/disciplines/{PROF}/settings",
               json={"difficulty": "avancado", "question_style": "pratico", "question_count": 2})
    quiz = client.post("/api/ai/quiz", json={"discipline_id": PROF, "outcome_id": "RA2"}).json()
    assert fake_gemini["n"] == 2
    assert {q["difficulty"] for q in quiz["questions"]} == {"avancado"}
    assert len(quiz["questions"]) == 2


def test_gemini_unavailable_is_503(client, material, monkeypatch):
    # IA indisponível (credencial ausente) → erro explícito, sem resposta fictícia. Simulado para não depender
    # do ambiente nem gastar créditos.
    from app import ia

    def no_creds(*a, **k):
        raise RuntimeError("sem credenciais")

    monkeypatch.setattr(ia, "cliente", no_creds)
    r = client.post("/api/ai/quiz", json={"discipline_id": PROF})
    assert r.status_code in (502, 503)


def test_answer_submit_and_analytics(client, material, fake_gemini):
    quiz = client.post("/api/ai/quiz", json={"discipline_id": PROF, "outcome_id": "RA2"}).json()
    qid, qs = quiz["quiz_id"], quiz["questions"]

    # aluno de outra disciplina não acessa
    assert client.get(f"/api/quizzes/{qid}", params={"ra": "00260004"}).status_code == 403

    a1 = client.post(f"/api/quiz/{qid}/answer", json={"ra": "20260001", "question_id": qs[0]["question_id"],
                                                      "selected_option": "B"}).json()
    assert a1["correct"] is True and a1["references"][0]["page"] == 1
    assert a1["references"][0]["filename"] == "Aula_04_Observer.pdf"
    # resposta travada
    assert client.post(f"/api/quiz/{qid}/answer", json={"ra": "20260001", "question_id": qs[0]["question_id"],
                                                        "selected_option": "C"}).status_code == 409
    view = client.get(f"/api/quizzes/{qid}", params={"ra": "20260001"}).json()
    assert len(view["answers"]) == 1 and view["attempt_id"] is None

    body = {"ra": "20260001", "quiz_id": qid, "answers": [
        {"question_id": qs[1]["question_id"], "selected_option": "A"},   # errada (correta C)
        {"question_id": qs[2]["question_id"], "selected_option": "A"},   # certa
    ]}
    res = client.post("/api/quiz/submit", json=body).json()
    assert (res["correct_count"], res["incorrect_count"], res["accuracy"]) == (2, 1, 66.7)
    assert res["duplicate"] is False
    dup = client.post("/api/quiz/submit", json=body).json()
    assert dup["duplicate"] is True and dup["attempt_id"] == res["attempt_id"]

    # segundo aluno erra tudo
    client.post("/api/quiz/submit", json={"ra": "20260002", "quiz_id": qid, "answers": [
        {"question_id": q["question_id"], "selected_option": "D"} for q in qs]})

    an = client.get(f"/api/disciplines/{PROF}/analytics").json()
    assert an["participants"] == 2 and an["completed_quizzes"] == 2 and an["answers"] == 6
    assert an["accuracy"] == pytest.approx(33.3)
    obs = next(t for t in an["topics"] if t["name"] == "Observer")
    assert (obs["answered"], obs["incorrect"], obs["error_rate"]) == (4, 3, 75.0)
    assert obs["severity"] == "critical" and obs["low_sample"] is True
    assert an["questions"][0]["label"].startswith("Simulado RA2")
    assert {s["ra"] for s in an["students"]} == {"20260001", "20260002"}
    assert client.get(f"/api/disciplines/{PROF}/analytics", params={"outcome_id": "RA1"}).json()["answers"] == 0

    perf = client.get(f"/api/v1/performance/20260001/{PROF}").json()
    assert perf["completed_quizzes"] == 1 and perf["total_questions"] == 3 and perf["correct_answers"] == 2
    assert perf["integration_mode"] == "demo" and perf["assessment_type"] == "formative"
    agg = client.get(f"/api/v1/disciplines/{PROF}/performance").json()
    assert agg["participants"] == 2 and "students" not in agg

    teacher = client.get(f"/api/quizzes/{qid}/teacher").json()
    assert teacher["attempts"] == 2 and teacher["questions"][0]["correct_option"] == "B"

    lst = client.get(f"/api/disciplines/{PROF}/quizzes", params={"ra": "20260001"}).json()
    assert lst[0]["my_status"] == "completed" and lst[0]["my_accuracy"] == 66.7


def test_private_review_excluded_from_analytics(client, material, fake_gemini):
    """Tentativa private_review gravada direto no store não pode afetar indicadores nem a API institucional."""
    from app.store import store
    quiz = client.post("/api/ai/quiz", json={"discipline_id": PROF, "ra": "20260001"}).json()
    q = store().get("quizzes", quiz["quiz_id"])
    q["quiz_type"] = "private_review"
    store().put("quizzes", q["quiz_id"], q)
    client.post("/api/quiz/submit", json={"ra": "20260001", "quiz_id": q["quiz_id"], "answers": [
        {"question_id": x["question_id"], "selected_option": "D"} for x in q["questions"]]})
    an = client.get(f"/api/disciplines/{PROF}/analytics").json()
    assert an["answers"] == 0 and an["completed_quizzes"] == 0
    assert client.get(f"/api/v1/performance/20260001/{PROF}").json()["completed_quizzes"] == 0
    # outro aluno não enxerga o simulado privado/do colega
    assert client.get(f"/api/quizzes/{q['quiz_id']}", params={"ra": "20260002"}).status_code == 403
    assert client.get(f"/api/quizzes/{q['quiz_id']}/teacher").status_code == 403
