"""Indicadores do professor (RF04), insights (RF05) e API institucional demo. Frente C (+A no insight).

Regra: só tentativas com quiz_type == "regular" entram em qualquer cálculo daqui (ver services/analytics.py).
"""

from __future__ import annotations

from fastapi import APIRouter

from app.deps import get_discipline, require_enrollment, require_professor_discipline
from app.models import (
    Analytics,
    CurationActionRequest,
    CurationRecommendation,
    CurationSearchRequest,
    CurationSearchResponse,
    InsightRequest,
    InsightResponse,
    StudentPerformance,
)
from app.services import analytics as svc
from app.services import curation as curation_svc
from app.services import gemini_tasks
from app.services import insight as insight_svc

router = APIRouter(prefix="/api", tags=["indicadores"])


@router.get("/disciplines/{discipline_id}/analytics", response_model=Analytics)
def analytics(discipline_id: str, outcome_id: str | None = None, quiz_id: str | None = None):
    require_professor_discipline(discipline_id)
    return svc.discipline_analytics(discipline_id, outcome_id, quiz_id)


@router.post("/disciplines/{discipline_id}/insight", response_model=InsightResponse)
def insight(discipline_id: str, body: InsightRequest):
    """Recomendações da IA sobre os indicadores já calculados (somente simulados regulares)."""
    discipline = require_professor_discipline(discipline_id)
    gemini_tasks.check_rate_limit(f"prof:{discipline_id}")
    return insight_svc.generate(discipline, body.outcome_id, body.quiz_id)


@router.get("/disciplines/{discipline_id}/curation", response_model=list[CurationRecommendation])
def list_curation(discipline_id: str):
    """Biblioteca de curadoria acadêmica do professor (isolada da base dos alunos)."""
    require_professor_discipline(discipline_id)
    return curation_svc.list_for(discipline_id)


@router.post("/disciplines/{discipline_id}/curation/search", response_model=CurationSearchResponse)
def search_curation(discipline_id: str, body: CurationSearchRequest):
    """Pesquisa externa real (OpenAlex + Crossref) orientada pelos PDFs e dificuldades da turma."""
    discipline = require_professor_discipline(discipline_id)
    gemini_tasks.check_rate_limit(f"prof:{discipline_id}")
    return curation_svc.search_and_curate(discipline, outcome_id=body.outcome_id, query=body.query)


@router.patch("/disciplines/{discipline_id}/curation/{recommendation_id}", response_model=CurationRecommendation)
def curation_action(discipline_id: str, recommendation_id: str, body: CurationActionRequest):
    """Governança docente sobre recomendações acadêmicas."""
    require_professor_discipline(discipline_id)
    return curation_svc.apply_action(discipline_id, recommendation_id, body.action, body.outcome_id)


@router.get("/v1/performance/{ra}/{discipline_id}", response_model=StudentPerformance, tags=["integração"])
def student_performance(ra: str, discipline_id: str):
    """Indicadores formativos do aluno (somente simulados regulares). Contrato para integração futura com o AVA."""
    _, discipline = require_enrollment(ra, discipline_id)
    return svc.student_performance(ra, discipline)


@router.get("/v1/disciplines/{discipline_id}/performance", tags=["integração"])
def discipline_performance(discipline_id: str):
    """Indicadores coletivos agregados (sem identificar alunos), somente simulados regulares."""
    return svc.discipline_performance(get_discipline(discipline_id))
