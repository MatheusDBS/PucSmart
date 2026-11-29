"""Chat (RF10), resumos (RF11) e geração de simulados (RF03/RF12). Frente A."""

from __future__ import annotations

from fastapi import APIRouter

from app.deps import get_discipline, require_enrollment
from app.models import (
    ChatRequest, ChatResponse, QuizGenerateRequest, QuizPublic, SummaryRequest, SummaryResponse,
)
from app.services import chat as chat_svc
from app.services import gemini_tasks, quiz
from app.services import summary as summary_svc

router = APIRouter(prefix="/api", tags=["ia"])


@router.post("/ai/chat", response_model=ChatResponse)
def chat(body: ChatRequest):
    """Resposta fundamentada só nos PDFs da disciplina; sem evidência → recusa padrão (sem chamar a IA)."""
    _, discipline = require_enrollment(body.ra, body.discipline_id)
    gemini_tasks.check_rate_limit(f"ra:{body.ra}")
    return chat_svc.ask(
        ra=body.ra, discipline=discipline, question=body.question,
        conversation_id=body.conversation_id, outcome_id=body.outcome_id,
        quiz_context=body.quiz_context,
    )


@router.get("/students/{ra}/chats")
def chats(ra: str, discipline_id: str):
    require_enrollment(ra, discipline_id)
    return chat_svc.history(ra, discipline_id)


@router.post("/ai/summary", response_model=SummaryResponse)
def summary(body: SummaryRequest):
    _, discipline = require_enrollment(body.ra, body.discipline_id)
    gemini_tasks.check_rate_limit(f"ra:{body.ra}")
    return summary_svc.generate(ra=body.ra, discipline=discipline, outcome_id=body.outcome_id,
                                material_ids=body.material_ids, topic=body.topic)


@router.get("/students/{ra}/summaries")
def summaries(ra: str, discipline_id: str, outcome_id: str | None = None):
    require_enrollment(ra, discipline_id)
    return summary_svc.history(ra, discipline_id, outcome_id)


@router.get("/summaries/{summary_id}", response_model=SummaryResponse)
def get_summary(summary_id: str, ra: str):
    return summary_svc.get(summary_id, ra)


@router.post("/ai/quiz", response_model=QuizPublic)
def generate_quiz(body: QuizGenerateRequest):
    """Simulado regular. Sem `ra` = publicado pelo professor para a turma; com `ra` = gerado pelo aluno."""
    discipline = require_enrollment(body.ra, body.discipline_id)[1] if body.ra else get_discipline(body.discipline_id)
    gemini_tasks.check_rate_limit(f"ra:{body.ra}" if body.ra else f"prof:{body.discipline_id}")
    return quiz.generate(
        discipline=discipline, outcome_id=body.outcome_id, material_ids=body.material_ids, ra=body.ra,
        question_count=body.question_count, difficulty=body.difficulty,
        question_style=body.question_style, focus_topics=body.topic_names or None,
    )
