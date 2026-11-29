"""Insights pedagógicos (RF05): o backend calcula, a IA só interpreta. Números citados pela IA são conferidos."""

from __future__ import annotations

import json
import re

from fastapi import HTTPException

from app.models import Insight, InsightResponse, now_iso
from app.services import analytics, gemini_tasks, rag

MIN_ANSWERS = 10


def _allowed_numbers(a) -> set[float]:
    nums = {a.accuracy, a.error_rate, float(a.participants), float(a.enrolled), float(a.completed_quizzes), float(a.answers)}
    for t in a.topics:
        nums |= {t.error_rate, float(t.answered), float(t.incorrect), float(t.answered - t.incorrect)}
    for q in a.questions:
        nums |= {q.error_rate, float(q.answered)}
    if a.enrolled:
        nums.add(round(100 * a.participants / a.enrolled, 1))
    return nums


_NUM = re.compile(r"(?<![\w.])(\d+(?:[.,]\d+)?)\s*(%|respostas?|alunos?|estudantes?|simulados?|tentativas?|quest[õo]es)",
                  re.IGNORECASE)


def numbers_ok(text: str, allowed: set[float]) -> bool:
    """Todo número com unidade (%, alunos, respostas…) no texto precisa existir nos indicadores."""
    for raw, _unit in _NUM.findall(text):
        v = float(raw.replace(",", "."))
        if not any(abs(v - x) <= 0.15 for x in allowed):
            return False
    return True


def generate(discipline: dict, outcome_id: str | None, quiz_id: str | None) -> InsightResponse:
    did = discipline["discipline_id"]
    a = analytics.discipline_analytics(did, outcome_id, quiz_id)
    based_on = {"answers": a.answers, "participants": a.participants, "completed_quizzes": a.completed_quizzes}
    if a.answers == 0:
        return InsightResponse(insights=[], based_on=based_on, generated_at=now_iso(),
                               sample_warning="Ainda não há respostas de simulados regulares para gerar recomendações.")

    warning = None
    if a.answers < MIN_ANSWERS or any(t.low_sample for t in a.topics[:3]):
        warning = ("Amostra pequena: há poucas respostas em alguns tópicos. Use estas recomendações como indício, "
                   "não como conclusão.")

    # Indicadores enviados à IA: sem nomes nem RAs de alunos (privacidade).
    indicators = {
        "filtro": {"ra_resultado_aprendizagem": outcome_id, "simulado": quiz_id},
        "participantes": a.participants, "matriculados": a.enrolled, "simulados_concluidos": a.completed_quizzes,
        "respostas": a.answers, "taxa_acerto_geral_pct": a.accuracy, "taxa_erro_geral_pct": a.error_rate,
        "topicos": [t.model_dump() for t in a.topics[:8]],
        "questoes_mais_erradas": [q.model_dump(exclude={"quiz_id", "question_id"}) for q in a.questions[:5]],
    }
    chunks, seen = [], set()
    for t in a.topics[:3]:
        for c, *_ in rag.search(did, t.name, k=2, outcome_id=outcome_id):
            if c["chunk_id"] not in seen:
                chunks.append(c)
                seen.add(c["chunk_id"])

    gen = gemini_tasks.pedagogical_insights(discipline_name=discipline["name"],
                                            indicators_json=json.dumps(indicators, ensure_ascii=False), chunks=chunks)
    allowed, topic_ids = _allowed_numbers(a), {t.topic_id for t in a.topics}
    out = []
    for g in gen.insights:
        if not g.text.strip() or not numbers_ok(g.title + " " + g.text, allowed):
            continue  # descarta recomendação com número que não veio do backend
        out.append(Insight(title=g.title.strip(), text=g.text.strip(),
                           topic_ids=[t for t in g.topic_ids if t in topic_ids],
                           material_refs=rag.resolve_references(did, g.chunk_ids, seen)))
    if not out:
        raise HTTPException(502, "A IA não gerou recomendações consistentes com os indicadores. Tente novamente.")
    return InsightResponse(insights=out, sample_warning=warning, based_on=based_on, generated_at=now_iso())
