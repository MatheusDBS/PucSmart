"""Resposta, correção, tentativas e revisão adaptativa privada (RF12/RF13). Frente C (+A na revisão)."""

from __future__ import annotations

from fastapi import APIRouter

from app.deps import get_discipline, require_enrollment
from app.models import (
    AdaptiveReviewsOverview, AnswerRequest, AnswerResult, AttemptResult, QuizProgress, QuizProgressIn, QuizPublic,
    QuizStudentView, QuizSummary, ReviewRequest, SubmitRequest, TeacherQuiz,
)
from app.services import gemini_tasks
from app.services import quiz as svc

router = APIRouter(prefix="/api", tags=["simulados"])


@router.get("/disciplines/{discipline_id}/quizzes", response_model=list[QuizSummary])
def list_quizzes(discipline_id: str, outcome_id: str | None = None, ra: str | None = None):
    """Com `ra`: simulados do professor + os do próprio aluno. Sem `ra` (professor): só regulares."""
    if ra:
        require_enrollment(ra, discipline_id)
    else:
        get_discipline(discipline_id)
    return svc.list_for(discipline_id, outcome_id, ra)


@router.get("/quizzes/{quiz_id}", response_model=QuizStudentView)
def get_quiz(quiz_id: str, ra: str):
    return svc.student_view(svc.get_quiz(quiz_id), ra)


@router.get("/quizzes/{quiz_id}/teacher", response_model=TeacherQuiz)
def get_quiz_teacher(quiz_id: str):
    return svc.teacher_view(svc.get_quiz(quiz_id))


@router.post("/quiz/{quiz_id}/answer", response_model=AnswerResult)
def answer(quiz_id: str, body: AnswerRequest):
    return svc.answer(quiz_id, body.ra, body.question_id, body.selected_option)


@router.put("/quiz/{quiz_id}/progress", response_model=QuizProgress)
def save_progress(quiz_id: str, body: QuizProgressIn):
    return svc.save_progress(quiz_id, body.ra, body.current_index, body.chat_conversation_id)


@router.post("/quiz/submit", response_model=AttemptResult)
def submit(body: SubmitRequest):
    return svc.submit(body.quiz_id, body.ra, [(a.question_id, a.selected_option) for a in body.answers])


@router.post("/quiz/{quiz_id}/review", response_model=QuizPublic)
def review(quiz_id: str, body: ReviewRequest):
    """Gera um simulado privado focado nos erros do aluno (não alimenta indicadores coletivos)."""
    gemini_tasks.check_rate_limit(f"ra:{body.ra}")
    return svc.private_review(quiz_id, body.ra)


@router.get("/students/{ra}/adaptive-reviews", response_model=AdaptiveReviewsOverview)
def adaptive_reviews(ra: str, discipline_id: str):
    """Histórico privado de revisões adaptativas e evolução por tópico do próprio aluno."""
    require_enrollment(ra, discipline_id)
    return svc.adaptive_reviews_overview(discipline_id, ra)
