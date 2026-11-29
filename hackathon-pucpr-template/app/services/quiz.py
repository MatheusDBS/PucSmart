"""Simulados: geração (via Frente A), visibilidade, resposta travada, correção e tentativas idempotentes (Frente C).

Gabarito nunca sai daqui antes de a questão ser respondida pelo aluno.
"""

from __future__ import annotations

import hashlib
import uuid

from fastapi import HTTPException

from app.models import (
    AdaptiveReviewItem, AdaptiveReviewsOverview, AnswerResult, AttemptQuestion, AttemptResult, Option,
    QuestionFull, QuestionPublic, QuizProgress, QuizPublic, QuizStudentView, QuizSummary, RecommendedReview,
    TeacherQuestion, TeacherQuiz, TopicEvolution, TopicResult, now_iso,
)
from app.routes.pedagogy import load_settings
from app.seed import outcome_doc_id
from app.services import gemini_tasks, rag, topics
from app.store import store

MAX_CONTEXT_CHUNKS = 14
LETTERS = ["A", "B", "C", "D"]


# --------------------------------------------------------------------------- geração


def quiz_category(quiz: dict) -> str:
    if quiz.get("quiz_type") == "private_review":
        return "ADAPTIVE_REVIEW"
    if quiz.get("created_by") == "student":
        return "PERSONAL"
    return "PROFESSOR"


def generate(*, discipline: dict, outcome_id: str | None, material_ids: list[str], ra: str | None,
             question_count: int | None, difficulty: str | None, quiz_type: str = "regular",
             source_quiz_id: str | None = None, focus_topics: list[str] | None = None,
             avoid_statements: list[str] | None = None, question_style: str | None = None) -> QuizPublic:
    did = discipline["discipline_id"]
    s = store()
    outcome = None
    if outcome_id:
        outcome = s.get("learning_outcomes", outcome_doc_id(did, outcome_id))
        if not outcome:
            raise HTTPException(400, f"{outcome_id} não existe nesta disciplina.")
    mats = {m["material_id"]: m for m in s.where("materials", discipline_id=did)}
    for mid in material_ids:
        if mid not in mats:
            raise HTTPException(400, "Material não pertence a esta disciplina.")
        if mats[mid].get("processing_status") != "ready" or not mats[mid].get("ai_enabled", True):
            raise HTTPException(400, f"{mats[mid]['filename']} não está autorizado ou disponível para a IA.")

    chunks = rag.scope_chunks(did, outcome_id, material_ids or None)
    if not chunks:
        raise HTTPException(400, "Não há materiais processados neste escopo para gerar o simulado.")

    cfg = load_settings(did)
    if question_style:
        cfg = cfg.model_copy(update={"question_style": question_style})
    n = question_count or cfg.question_count
    diff = difficulty or cfg.difficulty
    topic_cache = topics.ensure_from_settings(did, cfg.priority_topics + cfg.assessment_topics)

    # Contexto: prioriza trechos sobre os tópicos em foco/prioritários e completa com amostra uniforme (cobertura).
    focus_terms = " ".join(focus_topics or cfg.priority_topics + cfg.assessment_topics)
    picked: list[dict] = []
    if focus_terms.strip():
        picked = [c for c, *_ in rag.search(did, focus_terms, k=MAX_CONTEXT_CHUNKS // 2, outcome_id=outcome_id,
                                            material_ids=material_ids or None)]
    ids = {c["chunk_id"] for c in picked}
    picked += [c for c in rag.spread(chunks, MAX_CONTEXT_CHUNKS) if c["chunk_id"] not in ids]
    picked = picked[:MAX_CONTEXT_CHUNKS]
    allowed = {c["chunk_id"] for c in picked}

    if material_ids:
        scope_label = ", ".join(mats[m]["filename"] for m in material_ids)
    elif outcome:
        scope_label = f"{outcome_id} — {outcome['name']}"
    else:
        scope_label = "Todos os materiais da disciplina"

    gen = gemini_tasks.generate_quiz_questions(
        discipline_name=discipline["name"], scope_label=scope_label, chunks=picked, cfg=cfg, n=n,
        difficulty=diff, existing_topics=[t["name"] for t in topic_cache], focus_topics=focus_topics,
        avoid_statements=avoid_statements,
    )

    questions: list[QuestionFull] = []
    for g in gen.questions:
        opts = [o.strip() for o in g.options]
        if len(opts) != 4 or any(not o for o in opts) or len(set(map(str.lower, opts))) != 4:
            continue
        if not 0 <= g.correct_index <= 3 or not g.statement.strip() or not g.explanation.strip():
            continue
        refs = rag.resolve_references(did, g.chunk_ids, allowed)
        if not refs:  # questão sem fundamentação verificável é descartada
            continue
        t = topics.resolve(did, g.topic, topic_cache)
        questions.append(QuestionFull(
            question_id="q_" + uuid.uuid4().hex[:10], topic_id=t["topic_id"], topic_name=t["name"],
            difficulty=diff, statement=g.statement.strip(),
            options=[Option(key=LETTERS[i], text=o) for i, o in enumerate(opts)],
            correct_option=LETTERS[g.correct_index], explanation=g.explanation.strip(), references=refs,
        ))
        if len(questions) == n:
            break
    if not questions:
        raise HTTPException(502, "A IA não gerou questões fundamentadas nos materiais. Tente novamente.")

    prefix = "Revisão adaptativa" if quiz_type == "private_review" else ("Simulado pessoal" if ra else "Simulado")
    if outcome_id and not material_ids:
        title = f"{prefix} {outcome_id} — {outcome['name']}"
    else:
        title = f"{prefix} — {scope_label}"
    created_by = "student" if ra else "professor"
    quiz = {
        "quiz_id": "z_" + uuid.uuid4().hex[:10], "discipline_id": did, "outcome_id": outcome_id,
        "material_ids": material_ids, "quiz_type": quiz_type,
        "category": "ADAPTIVE_REVIEW" if quiz_type == "private_review" else ("PERSONAL" if ra else "PROFESSOR"),
        "source_quiz_id": source_quiz_id,
        "title": title[:140], "created_by": created_by, "student_ra": ra,
        "difficulty": diff, "questions": [q.model_dump() for q in questions],
        "settings_snapshot": cfg.model_dump(), "created_at": now_iso(),
    }
    s.put("quizzes", quiz["quiz_id"], quiz)
    return to_public(quiz)


def to_public(quiz: dict) -> QuizPublic:
    return QuizPublic(
        quiz_id=quiz["quiz_id"], discipline_id=quiz["discipline_id"], outcome_id=quiz.get("outcome_id"),
        quiz_type=quiz["quiz_type"], category=quiz_category(quiz), source_quiz_id=quiz.get("source_quiz_id"),
        title=quiz["title"], created_by=quiz["created_by"], difficulty=quiz.get("difficulty", "intermediario"),
        created_at=quiz["created_at"],
        questions=[QuestionPublic(**{k: q[k] for k in QuestionPublic.model_fields}) for q in quiz["questions"]],
    )


# --------------------------------------------------------------------------- acesso


def get_quiz(quiz_id: str) -> dict:
    q = store().get("quizzes", quiz_id)
    if not q:
        raise HTTPException(404, "Simulado não encontrado.")
    return q


def visible_to(quiz: dict, ra: str) -> bool:
    if quiz["created_by"] == "professor":
        return quiz["quiz_type"] == "regular"
    return quiz.get("student_ra") == ra


def require_visible(quiz: dict, ra: str) -> None:
    from app.deps import require_enrollment

    require_enrollment(ra, quiz["discipline_id"])
    if not visible_to(quiz, ra):
        raise HTTPException(403, "Este simulado não está disponível para este RA.")


def attempt_id(quiz_id: str, ra: str) -> str:
    return "a_" + hashlib.sha256(f"{quiz_id}:{ra}".encode()).hexdigest()[:16]


def _lock_id(quiz_id: str, ra: str, question_id: str) -> str:
    return f"{quiz_id}:{ra}:{question_id}"


def _answer_result(q: dict, selected: str) -> AnswerResult:
    return AnswerResult(
        question_id=q["question_id"], selected_option=selected, correct=selected == q["correct_option"],
        correct_option=q["correct_option"], explanation=q["explanation"], references=q["references"],
    )


def locked_answers(quiz: dict, ra: str) -> dict[str, str]:
    rows = store().where("quiz_answers", quiz_id=quiz["quiz_id"], student_ra=ra)
    return {r["question_id"]: r["selected_option"] for r in rows}


def _progress_id(quiz_id: str, ra: str) -> str:
    return f"{quiz_id}:{ra}"


def save_progress(quiz_id: str, ra: str, current_index: int, chat_conversation_id: str | None = None) -> QuizProgress:
    quiz = get_quiz(quiz_id)
    require_visible(quiz, ra)
    s = store()
    pid = _progress_id(quiz_id, ra)
    prev = s.get("quiz_progress", pid) or {}
    now = now_iso()
    max_idx = max(0, len(quiz.get("questions", [])) - 1)
    safe_idx = max(0, min(current_index, max_idx))
    conv_id = chat_conversation_id if chat_conversation_id is not None else prev.get("chat_conversation_id")
    doc = {
        "quiz_id": quiz_id,
        "ra": ra,
        "current_index": safe_idx,
        "chat_conversation_id": conv_id,
        "started_at": prev.get("started_at") or now,
        "last_activity_at": now,
    }
    s.put("quiz_progress", pid, doc)
    return QuizProgress(**doc)


def student_view(quiz: dict, ra: str) -> QuizStudentView:
    require_visible(quiz, ra)
    s = store()
    by_id = {q["question_id"]: q for q in quiz["questions"]}
    answers = [_answer_result(by_id[qid], sel) for qid, sel in locked_answers(quiz, ra).items() if qid in by_id]
    att = s.get("quiz_attempts", attempt_id(quiz["quiz_id"], ra))
    prog = s.get("quiz_progress", _progress_id(quiz["quiz_id"], ra)) or {}
    conv_id = prog.get("chat_conversation_id")
    chat_msgs = []
    if conv_id:
        conv = s.get("chats", conv_id)
        if conv and conv.get("student_ra") == ra:
            chat_msgs = conv.get("messages", [])
    return QuizStudentView(
        **to_public(quiz).model_dump(),
        answers=answers,
        attempt_id=att["attempt_id"] if att else None,
        current_index=prog.get("current_index", 0),
        chat_conversation_id=conv_id,
        chat_messages=chat_msgs,
        started_at=prog.get("started_at"),
        last_activity_at=prog.get("last_activity_at"),
    )


# --------------------------------------------------------------------------- resposta e correção


def answer(quiz_id: str, ra: str, question_id: str, selected: str) -> AnswerResult:
    quiz = get_quiz(quiz_id)
    require_visible(quiz, ra)
    q = next((q for q in quiz["questions"] if q["question_id"] == question_id), None)
    if not q:
        raise HTTPException(404, "Questão não encontrada neste simulado.")
    s = store()
    lid = _lock_id(quiz_id, ra, question_id)
    prev = s.get("quiz_answers", lid)
    if prev:
        if prev["selected_option"] != selected:
            raise HTTPException(409, "Esta questão já foi respondida; a resposta não pode ser alterada.")
        return _answer_result(q, selected)
    if s.get("quiz_attempts", attempt_id(quiz_id, ra)):
        raise HTTPException(409, "Este simulado já foi finalizado.")
    s.put("quiz_answers", lid, {
        "quiz_id": quiz_id, "student_ra": ra, "question_id": question_id, "selected_option": selected,
        "answered_at": now_iso(),
    })
    idx = next((idx for idx, qq in enumerate(quiz["questions"]) if qq["question_id"] == question_id), 0)
    save_progress(quiz_id, ra, idx)
    return _answer_result(q, selected)


def submit(quiz_id: str, ra: str, extra: list[tuple[str, str]]) -> AttemptResult:
    quiz = get_quiz(quiz_id)
    require_visible(quiz, ra)
    s = store()
    aid = attempt_id(quiz_id, ra)
    existing = s.get("quiz_attempts", aid)
    if existing:  # idempotente: reenvio não conta de novo
        res = AttemptResult(**existing["result"], duplicate=True)
        if not res.topic_evolution and res.topic_results:
            res.topic_evolution = _topic_evolution(
                quiz["discipline_id"], ra, {t.topic_id for t in res.topic_results}
            )
        return res

    qids = {q["question_id"] for q in quiz["questions"]}
    locked = locked_answers(quiz, ra)
    for qid, sel in extra:
        if qid not in qids:
            raise HTTPException(400, "Resposta para questão inexistente neste simulado.")
        if qid not in locked:
            s.put("quiz_answers", _lock_id(quiz_id, ra, qid), {
                "quiz_id": quiz_id, "student_ra": ra, "question_id": qid, "selected_option": sel,
                "answered_at": now_iso(),
            })
            locked[qid] = sel

    per_q, by_topic = [], {}
    for q in quiz["questions"]:
        sel = locked.get(q["question_id"])
        ok = sel == q["correct_option"]
        per_q.append(AttemptQuestion(**q, selected_option=sel, correct=ok))
        t = by_topic.setdefault(q["topic_id"], {"name": q["topic_name"], "answered": 0, "correct": 0})
        t["answered"] += 1
        t["correct"] += int(ok)

    total = len(per_q)
    correct = sum(1 for q in per_q if q.correct)
    topic_results = [
        TopicResult(topic_id=tid, name=v["name"], answered=v["answered"], correct=v["correct"],
                    error_rate=round(100 * (v["answered"] - v["correct"]) / v["answered"], 1))
        for tid, v in by_topic.items()
    ]
    weak = [t.topic_id for t in sorted(topic_results, key=lambda t: -t.error_rate) if t.error_rate > 0]
    result = AttemptResult(
        attempt_id=aid, quiz_id=quiz_id, quiz_type=quiz["quiz_type"], ra=ra, discipline_id=quiz["discipline_id"],
        correct_count=correct, incorrect_count=total - correct,
        accuracy=round(100 * correct / total, 1) if total else 0.0,
        topic_results=topic_results, questions=per_q, weak_topics=weak, completed_at=now_iso(),
    )
    attempt_doc = {
        "attempt_id": aid, "quiz_id": quiz_id, "student_ra": ra, "discipline_id": quiz["discipline_id"],
        "outcome_id": quiz.get("outcome_id"), "quiz_type": quiz["quiz_type"],
        "created_by": quiz.get("created_by", "professor"), "category": quiz_category(quiz),
        "answers": [{"question_id": q.question_id, "topic_id": q.topic_id, "selected_option": q.selected_option,
                     "correct": q.correct} for q in per_q],
        "correct_count": result.correct_count, "incorrect_count": result.incorrect_count,
        "accuracy": result.accuracy, "topic_results": [t.model_dump() for t in topic_results],
        "completed_at": result.completed_at,
    }
    s.put("quiz_attempts", aid, attempt_doc)
    result.topic_evolution = _topic_evolution(quiz["discipline_id"], ra, {t.topic_id for t in topic_results})
    attempt_doc["result"] = result.model_dump(exclude={"duplicate"})
    s.put("quiz_attempts", aid, attempt_doc)
    return result


# --------------------------------------------------------------------------- revisão adaptativa privada


def _topic_evolution(discipline_id: str, ra: str, filter_topic_ids: set[str] | None = None) -> list[TopicEvolution]:
    """Calcula evolução individual por tópico usando apenas tentativas do próprio aluno."""
    atts = sorted(
        store().where("quiz_attempts", discipline_id=discipline_id, student_ra=ra),
        key=lambda a: a.get("completed_at", ""),
    )
    history: dict[str, list[tuple[str, float]]] = {}
    for a in atts:
        for tr in a.get("topic_results", []):
            ans = tr.get("answered", 0)
            if not ans:
                continue
            tid = tr["topic_id"]
            if filter_topic_ids is not None and tid not in filter_topic_ids:
                continue
            acc = round(100 * tr.get("correct", 0) / ans, 1)
            history.setdefault(tid, []).append((tr["name"], acc))

    out = []
    for tid, pts in history.items():
        name = pts[-1][0]
        initial, latest = pts[0][1], pts[-1][1]
        out.append(TopicEvolution(
            topic_id=tid,
            topic_name=name,
            initial_accuracy=initial,
            latest_accuracy=latest,
            delta=round(latest - initial, 1),
            attempts_count=len(pts),
            needs_attention=latest < 70.0,
        ))
    out.sort(key=lambda x: (not x.needs_attention, x.latest_accuracy))
    return out


def private_review(source_quiz_id: str, ra: str) -> QuizPublic:
    """Novo simulado exclusivo do aluno, focado nos tópicos que ele errou. quiz_type=private_review:
    nunca entra em indicadores coletivos nem na API institucional (filtro em services/analytics.py)."""
    src = get_quiz(source_quiz_id)
    require_visible(src, ra)
    s = store()
    existing_rev = next(
        (
            q for q in s.where("quizzes", discipline_id=src["discipline_id"], student_ra=ra)
            if q.get("quiz_type") == "private_review" and q.get("source_quiz_id") == source_quiz_id
        ),
        None,
    )
    if existing_rev:
        return to_public(existing_rev)
    att = s.get("quiz_attempts", attempt_id(source_quiz_id, ra))
    if not att:
        raise HTTPException(400, "Finalize o simulado antes de pedir a revisão dos erros.")
    wrong_topics = [t for t in att["topic_results"] if t["answered"] > t["correct"]]
    if not wrong_topics:
        raise HTTPException(400, "Você não errou nenhuma questão neste simulado. Parabéns!")
    wrong_topics.sort(key=lambda t: -t["error_rate"])
    wrong = sum(t["answered"] - t["correct"] for t in wrong_topics)
    acc = att.get("accuracy", 0.0)
    adaptive_diff = "basico" if acc < 50 else ("intermediario" if acc < 80 else "avancado")
    q_count = min(10, max(3, wrong * 2 if len(wrong_topics) > 1 else wrong + 2))
    avoid = [q["statement"] for q in src.get("questions", [])]
    discipline = store().get("disciplines", src["discipline_id"])
    return generate(
        discipline=discipline, outcome_id=src.get("outcome_id"), material_ids=src.get("material_ids") or [], ra=ra,
        question_count=q_count, difficulty=adaptive_diff, quiz_type="private_review",
        source_quiz_id=source_quiz_id, focus_topics=[t["name"] for t in wrong_topics], avoid_statements=avoid,
    )


def adaptive_reviews_overview(discipline_id: str, ra: str) -> AdaptiveReviewsOverview:
    """Visão privada 'Minhas Revisões' do aluno: recomendadas, pendentes, concluídas e evolução."""
    s = store()
    quizzes = [q for q in s.where("quizzes", discipline_id=discipline_id) if visible_to(q, ra)]
    by_id = {q["quiz_id"]: q for q in quizzes}
    attempts = {a["quiz_id"]: a for a in s.where("quiz_attempts", discipline_id=discipline_id, student_ra=ra)}
    locked_by_quiz: dict[str, int] = {}
    for lk in s.where("quiz_answers", student_ra=ra):
        qid = lk.get("quiz_id")
        if qid in by_id:
            locked_by_quiz[qid] = locked_by_quiz.get(qid, 0) + 1

    sources_with_review = {q.get("source_quiz_id") for q in quizzes if q.get("quiz_type") == "private_review" and q.get("source_quiz_id")}

    recommended: list[RecommendedReview] = []
    pending: list[AdaptiveReviewItem] = []
    completed: list[AdaptiveReviewItem] = []

    for q in sorted(quizzes, key=lambda x: x["created_at"], reverse=True):
        qid = q["quiz_id"]
        att = attempts.get(qid)
        if att and att.get("incorrect_count", 0) > 0 and qid not in sources_with_review:
            weak_names = [t["name"] for t in sorted(att.get("topic_results", []), key=lambda x: -x.get("error_rate", 0)) if t["answered"] > t["correct"]]
            recommended.append(RecommendedReview(
                source_quiz_id=qid,
                source_title=q["title"],
                source_quiz_type=q["quiz_type"],
                outcome_id=q.get("outcome_id"),
                accuracy=att["accuracy"],
                incorrect_count=att["incorrect_count"],
                weak_topic_names=weak_names,
                completed_at=att["completed_at"],
            ))
        if q["quiz_type"] != "private_review":
            continue
        ans_cnt = locked_by_quiz.get(qid, 0)
        topics_list = list(dict.fromkeys(x["topic_name"] for x in q["questions"]))
        if att:
            still_weak = [t["name"] for t in att.get("topic_results", []) if t["answered"] > t["correct"]]
            completed.append(AdaptiveReviewItem(
                quiz_id=qid, title=q["title"], outcome_id=q.get("outcome_id"), source_quiz_id=q.get("source_quiz_id"),
                difficulty=q["difficulty"], question_count=len(q["questions"]), answered_count=len(q["questions"]),
                topics=topics_list, status="completed", accuracy=att["accuracy"],
                correct_count=att["correct_count"], incorrect_count=att["incorrect_count"],
                still_weak_topics=still_weak, created_at=q["created_at"], completed_at=att["completed_at"],
            ))
        else:
            pending.append(AdaptiveReviewItem(
                quiz_id=qid, title=q["title"], outcome_id=q.get("outcome_id"), source_quiz_id=q.get("source_quiz_id"),
                difficulty=q["difficulty"], question_count=len(q["questions"]), answered_count=ans_cnt,
                topics=topics_list, status="in_progress" if ans_cnt > 0 else "not_started",
                created_at=q["created_at"],
            ))

    evo = _topic_evolution(discipline_id, ra)
    return AdaptiveReviewsOverview(
        discipline_id=discipline_id,
        recommended=recommended,
        pending=pending,
        completed=completed,
        attention_topics=[t for t in evo if t.needs_attention],
        topic_evolution=evo,
    )


# --------------------------------------------------------------------------- listagens


def list_for(discipline_id: str, outcome_id: str | None, ra: str | None) -> list[QuizSummary]:
    s = store()
    all_quizzes = s.where("quizzes", discipline_id=discipline_id)
    by_id = {q["quiz_id"]: q for q in all_quizzes}
    quizzes = all_quizzes
    if outcome_id:
        quizzes = [q for q in quizzes if q.get("outcome_id") == outcome_id]
    quizzes = (
        [q for q in quizzes if visible_to(q, ra)]
        if ra
        else [q for q in quizzes if q["quiz_type"] == "regular" and q.get("created_by", "professor") == "professor"]
    )
    attempts = [a for a in s.where("quiz_attempts", discipline_id=discipline_id)]
    answered_counts: dict[str, int] = {}
    prog_map: dict[str, dict] = {}
    if ra:
        for lk in s.where("quiz_answers", student_ra=ra):
            qid = lk.get("quiz_id")
            if qid:
                answered_counts[qid] = answered_counts.get(qid, 0) + 1
        for p in s.where("quiz_progress", ra=ra):
            prog_map[p["quiz_id"]] = p

    out = []
    for q in sorted(quizzes, key=lambda q: q["created_at"], reverse=True):
        qid = q["quiz_id"]
        att = [a for a in attempts if a["quiz_id"] == qid]
        my = next((a for a in att if a["student_ra"] == ra), None) if ra else None
        ans_cnt = len(q["questions"]) if my else answered_counts.get(qid, 0)
        prog = prog_map.get(qid)
        in_prog = bool(ans_cnt > 0 or prog)
        src_id = q.get("source_quiz_id")
        src_title = by_id[src_id]["title"] if src_id and src_id in by_id else None
        out.append(QuizSummary(
            quiz_id=qid, title=q["title"], outcome_id=q.get("outcome_id"),
            material_ids=q.get("material_ids") or [], quiz_type=q["quiz_type"],
            category=quiz_category(q), created_by=q["created_by"],
            question_count=len(q["questions"]), difficulty=q["difficulty"],
            topics=list(dict.fromkeys(x["topic_name"] for x in q["questions"])),
            attempts=len(att), avg_accuracy=round(sum(a["accuracy"] for a in att) / len(att), 1) if att else None,
            my_status=(None if not ra else "completed" if my else "in_progress" if in_prog else "not_started"),
            my_accuracy=my["accuracy"] if my else None,
            correct_count=my["correct_count"] if my else None,
            answered_count=ans_cnt,
            source_quiz_id=src_id,
            source_title=src_title,
            last_activity_at=(my["completed_at"] if my else prog.get("last_activity_at") if prog else None),
            created_at=q["created_at"],
        ))
    return out


def teacher_view(quiz: dict) -> TeacherQuiz:
    """Curadoria somente leitura. Estatísticas só de simulados do professor (pessoais e revisões nunca aparecem)."""
    if quiz["quiz_type"] != "regular" or quiz.get("created_by", "professor") != "professor":
        raise HTTPException(403, "Simulados pessoais e revisões privadas não são visíveis ao professor.")
    att = store().where("quiz_attempts", quiz_id=quiz["quiz_id"])
    qs = []
    for q in quiz["questions"]:
        rows = [x for a in att for x in a["answers"] if x["question_id"] == q["question_id"] and x["selected_option"]]
        wrong = sum(1 for x in rows if not x["correct"])
        qs.append(TeacherQuestion(**q, answered=len(rows), error_rate=round(100 * wrong / len(rows), 1) if rows else None))
    return TeacherQuiz(
        quiz_id=quiz["quiz_id"], title=quiz["title"], outcome_id=quiz.get("outcome_id"), created_by=quiz["created_by"],
        attempts=len(att), avg_accuracy=round(sum(a["accuracy"] for a in att) / len(att), 1) if att else None,
        questions=qs, created_at=quiz["created_at"],
    )
