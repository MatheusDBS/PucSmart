"""Indicadores pedagógicos determinísticos (Frente C).

REGRA: só tentativas `regular` entram aqui. `private_review` é excluída na consulta, não na tela.
Taxa de erro de um tópico = respostas incorretas / respostas válidas do tópico × 100 (não é % de alunos).
"""

from __future__ import annotations

from collections import defaultdict

from app.models import Analytics, PerformanceTopic, QuestionStat, StudentPerformance, StudentStat, TopicStat, now_iso
from app.store import store

LOW_SAMPLE = 10  # respostas por tópico abaixo disso = amostra insuficiente


def severity(rate: float) -> str:
    return "critical" if rate > 50 else "attention" if rate >= 25 else "ok"


def regular_attempts(discipline_id: str, outcome_id: str | None = None, quiz_id: str | None = None,
                     ra: str | None = None) -> list[dict]:
    """Somente tentativas de simulados publicados pelo professor (PROFESSOR / regular sem created_by=student)."""
    rows = [
        a for a in store().where("quiz_attempts", discipline_id=discipline_id)
        if a.get("quiz_type") == "regular" and a.get("created_by", "professor") != "student"
    ]
    if outcome_id:
        rows = [a for a in rows if a.get("outcome_id") == outcome_id]
    if quiz_id:
        rows = [a for a in rows if a["quiz_id"] == quiz_id]
    if ra:
        rows = [a for a in rows if a["student_ra"] == ra]
    return rows


def _topic_names(discipline_id: str) -> dict[str, str]:
    return {t["topic_id"]: t["name"] for t in store().where("topics", discipline_id=discipline_id)}


def _valid(attempt: dict) -> list[dict]:
    """Respostas válidas = questões efetivamente respondidas."""
    return [x for x in attempt["answers"] if x.get("selected_option")]


def topic_stats(discipline_id: str, attempts: list[dict]) -> list[TopicStat]:
    names = _topic_names(discipline_id)
    agg: dict[str, list[int]] = defaultdict(lambda: [0, 0])  # [answered, incorrect]
    for a in attempts:
        for x in _valid(a):
            agg[x["topic_id"]][0] += 1
            agg[x["topic_id"]][1] += int(not x["correct"])
    out = []
    for tid, (n, wrong) in agg.items():
        rate = round(100 * wrong / n, 1)
        out.append(TopicStat(topic_id=tid, name=names.get(tid, tid), answered=n, incorrect=wrong, error_rate=rate,
                             severity=severity(rate), low_sample=n < LOW_SAMPLE))
    return sorted(out, key=lambda t: (-t.error_rate, -t.answered))


def discipline_analytics(discipline_id: str, outcome_id: str | None = None, quiz_id: str | None = None) -> Analytics:
    s = store()
    attempts = regular_attempts(discipline_id, outcome_id, quiz_id)
    enrolled = s.array_contains("students", "discipline_ids", discipline_id)
    valid = [x for a in attempts for x in _valid(a)]
    correct = sum(1 for x in valid if x["correct"])
    topics = topic_stats(discipline_id, attempts)

    quizzes = {q["quiz_id"]: q for q in s.where("quizzes", discipline_id=discipline_id) if q["quiz_type"] == "regular"}
    q_agg: dict[tuple[str, str], list[int]] = defaultdict(lambda: [0, 0])
    for a in attempts:
        for x in _valid(a):
            q_agg[(a["quiz_id"], x["question_id"])][0] += 1
            q_agg[(a["quiz_id"], x["question_id"])][1] += int(not x["correct"])
    questions = []
    for (qz, qid), (n, wrong) in q_agg.items():
        quiz = quizzes.get(qz)
        pos = next((i for i, q in enumerate(quiz["questions"]) if q["question_id"] == qid), None) if quiz else None
        label = f"{quiz['title']} — Questão {pos + 1}" if quiz and pos is not None else qid
        questions.append(QuestionStat(quiz_id=qz, question_id=qid, label=label, answered=n,
                                      error_rate=round(100 * wrong / n, 1)))
    questions.sort(key=lambda q: -q.error_rate)

    students = []
    for st in sorted(enrolled, key=lambda x: x["name"]):
        mine = [a for a in attempts if a["student_ra"] == st["ra"]]
        if not mine:
            continue
        mv = [x for a in mine for x in _valid(a)]
        worst = topic_stats(discipline_id, mine)
        students.append(StudentStat(
            ra=st["ra"], name=st["name"], completed_quizzes=len(mine),
            accuracy=round(100 * sum(x["correct"] for x in mv) / len(mv), 1) if mv else 0.0,
            main_difficulty=worst[0].name if worst and worst[0].incorrect else None,
        ))

    critical = next((t for t in topics if not t.low_sample and t.incorrect), None) or \
        next((t for t in topics if t.incorrect), None)
    return Analytics(
        discipline_id=discipline_id, filters={"outcome_id": outcome_id, "quiz_id": quiz_id},
        participants=len({a["student_ra"] for a in attempts}), enrolled=len(enrolled),
        completed_quizzes=len(attempts), answers=len(valid),
        accuracy=round(100 * correct / len(valid), 1) if valid else 0.0,
        error_rate=round(100 * (len(valid) - correct) / len(valid), 1) if valid else 0.0,
        topics=topics, questions=questions[:20], students=students, critical_topic=critical,
        has_demo_data=any(a.get("demo") for a in attempts), updated_at=now_iso(),
    )


def _performance_fields(discipline_id: str, attempts: list[dict]) -> dict:
    valid = [x for a in attempts for x in _valid(a)]
    correct = sum(1 for x in valid if x["correct"])
    stats = topic_stats(discipline_id, attempts)
    return {
        "completed_quizzes": len(attempts), "total_questions": len(valid), "correct_answers": correct,
        "incorrect_answers": len(valid) - correct,
        "accuracy": round(100 * correct / len(valid), 1) if valid else 0.0,
        "error_rate": round(100 * (len(valid) - correct) / len(valid), 1) if valid else 0.0,
        "topics": [PerformanceTopic(topic_id=t.topic_id, name=t.name, answered=t.answered,
                                    correct=t.answered - t.incorrect, error_rate=t.error_rate) for t in stats],
        "recommended_topics": [t.name for t in stats if t.error_rate >= 50],
    }


def student_performance(ra: str, discipline: dict) -> StudentPerformance:
    attempts = regular_attempts(discipline["discipline_id"], ra=ra)
    return StudentPerformance(ra=ra, discipline_id=discipline["discipline_id"], discipline_name=discipline["name"],
                              **_performance_fields(discipline["discipline_id"], attempts))


def discipline_performance(discipline: dict) -> dict:
    did = discipline["discipline_id"]
    attempts = regular_attempts(did)
    f = _performance_fields(did, attempts)
    f["topics"] = [t.model_dump() for t in f["topics"]]
    return {"discipline_id": did, "discipline_name": discipline["name"],
            "participants": len({a["student_ra"] for a in attempts}), **f,
            "assessment_type": "formative", "source": "PUCSmart", "integration_mode": "demo"}
