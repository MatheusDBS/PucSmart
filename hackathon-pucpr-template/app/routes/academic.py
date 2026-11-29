"""Alunos, disciplinas e Resultados de Aprendizagem (RA1, RA2…)."""

from __future__ import annotations

from fastapi import APIRouter

from app.deps import get_student, professor_disciplines, require_enrollment, require_professor_discipline
from app.models import Discipline, DisciplineDetail, LearningOutcome, Student
from app.store import store

router = APIRouter(prefix="/api", tags=["acadêmico"])


def _outcomes(discipline_id: str) -> list[LearningOutcome]:
    s = store()
    mats = s.where("materials", discipline_id=discipline_id)
    quizzes = [q for q in s.where("quizzes", discipline_id=discipline_id) if q.get("quiz_type") == "regular"]
    out = []
    for o in sorted(s.where("learning_outcomes", discipline_id=discipline_id), key=lambda o: o.get("order", 0)):
        oid = o["outcome_id"]
        linked = [m for m in mats if m.get("outcome_id") == oid and m.get("ai_enabled", True)]
        if any(m.get("processing_status") == "processing" for m in linked):
            sync_status = "indexing"
        elif any(m.get("processing_status") in ("error", "no_text") for m in linked):
            sync_status = "error"
        elif any(m.get("processing_status") == "ready" for m in linked):
            sync_status = "synced"
        else:
            sync_status = "empty"

        out.append(LearningOutcome(
            **o,
            material_count=sum(1 for m in linked if m.get("processing_status") == "ready"),
            quiz_count=sum(1 for q in quizzes if q.get("outcome_id") == oid),
            sync_status=sync_status,
        ))
    return out


@router.get("/students/{ra}", response_model=Student)
def student(ra: str):
    return get_student(ra)


@router.get("/students/{ra}/disciplines", response_model=list[Discipline])
def student_disciplines(ra: str):
    st = get_student(ra)
    return [d for d in store().where_in("disciplines", "discipline_id", st.get("discipline_ids", []))]


@router.get("/disciplines", response_model=list[Discipline])
def disciplines():
    """Visão do professor demonstrativo (sem autenticação no MVP)."""
    return professor_disciplines()


@router.get("/disciplines/{discipline_id}", response_model=DisciplineDetail)
def discipline(discipline_id: str, ra: str | None = None):
    d = require_enrollment(ra, discipline_id)[1] if ra else require_professor_discipline(discipline_id)
    cfg = store().get("pedagogical_settings", discipline_id) or {}
    return DisciplineDetail(**d, outcomes=_outcomes(discipline_id), assessment_topics=cfg.get("assessment_topics", []))


@router.get("/disciplines/{discipline_id}/outcomes", response_model=list[LearningOutcome])
def outcomes(discipline_id: str, ra: str | None = None):
    if ra:
        require_enrollment(ra, discipline_id)
    else:
        require_professor_discipline(discipline_id)
    return _outcomes(discipline_id)
