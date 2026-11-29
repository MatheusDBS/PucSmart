"""Validações reutilizadas pelas rotas (vínculo aluno↔disciplina, existência)."""

from __future__ import annotations

from fastapi import HTTPException

from app.store import store

DEMO_PROFESSOR_ID = "P001"


def get_student(ra: str) -> dict:
    st = store().get("students", ra)
    if not st:
        raise HTTPException(404, "RA não encontrado. Use um RA demonstrativo cadastrado.")
    return st


def get_discipline(discipline_id: str) -> dict:
    d = store().get("disciplines", discipline_id)
    if not d:
        raise HTTPException(404, "Disciplina não encontrada.")
    return d


def professor_disciplines(professor_id: str = DEMO_PROFESSOR_ID) -> list[dict]:
    """Disciplinas vinculadas ao professor demonstrativo."""
    prof = store().get("professors", professor_id)
    all_d = store().where("disciplines")
    if not prof:
        return all_d
    allowed = set(prof.get("discipline_ids", []))
    return [d for d in all_d if d["discipline_id"] in allowed or d.get("professor_id") == professor_id]


def require_professor_discipline(discipline_id: str, professor_id: str = DEMO_PROFESSOR_ID) -> dict:
    """Garante que a disciplina existe e está vinculada ao professor."""
    d = get_discipline(discipline_id)
    prof = store().get("professors", professor_id)
    if prof:
        allowed = set(prof.get("discipline_ids", []))
        if discipline_id not in allowed and d.get("professor_id") != professor_id:
            raise HTTPException(403, "Professor sem autorização para acessar esta disciplina.")
    return d


def require_enrollment(ra: str, discipline_id: str) -> tuple[dict, dict]:
    """Garante que o aluno existe e está vinculado à disciplina. Retorna (aluno, disciplina)."""
    st = get_student(ra)
    d = get_discipline(discipline_id)
    if discipline_id not in st.get("discipline_ids", []):
        raise HTTPException(403, "Este RA não está vinculado a esta disciplina.")
    return st, d

