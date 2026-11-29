"""Contratos da API (fonte de verdade). Espelho TS: frontend/src/types/api.ts · Doc: docs/API.md.

Mudou algo aqui? Avise a equipe e atualize os três arquivos.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


RA = Field(min_length=1, max_length=20, pattern=r"^[0-9A-Za-z]+$", description="Matrícula (string)")

# --------------------------------------------------------------------------- acadêmico


class Student(BaseModel):
    ra: str
    name: str
    discipline_ids: list[str]


SyncStatus = Literal["synced", "indexing", "empty", "error"]


class LearningOutcome(BaseModel):
    """RA = Resultado de Aprendizagem (unidade da disciplina)."""

    outcome_id: str
    discipline_id: str
    name: str
    description: str = ""
    order: int = 0
    material_count: int = 0
    quiz_count: int = 0
    sync_status: SyncStatus = "empty"


class Discipline(BaseModel):
    discipline_id: str
    name: str
    class_name: str = ""
    term: str = ""
    professor_id: str
    professor_name: str = ""
    description: str = ""
    demo: bool = True


class DisciplineDetail(Discipline):
    outcomes: list[LearningOutcome] = []
    assessment_topics: list[str] = []


ProcessingStatus = Literal["processing", "ready", "no_text", "error"]


class Material(BaseModel):
    material_id: str
    discipline_id: str
    outcome_id: str | None = None
    module_id: str | None = None
    module_name: str | None = None
    ai_enabled: bool = True
    filename: str
    storage_path: str = ""
    page_count: int = 0
    processing_status: ProcessingStatus = "processing"
    error: str | None = None
    chunk_count: int = 0
    created_at: str = Field(default_factory=now_iso)
    updated_at: str | None = None


class MaterialUpdate(BaseModel):
    outcome_id: str | None = None
    module_id: str | None = None
    module_name: str | None = None
    ai_enabled: bool | None = None


class Chunk(BaseModel):
    chunk_id: str
    document_id: str
    discipline_id: str
    outcome_id: str | None = None
    filename: str
    page_number: int
    text: str
    embedding: list[float] | None = None
    created_at: str = Field(default_factory=now_iso)


class Reference(BaseModel):
    document_id: str
    filename: str
    page: int
    chunk_id: str
    excerpt: str
    viewer_url: str


# --------------------------------------------------------------------------- parâmetros

Difficulty = Literal["basico", "intermediario", "avancado"]


class PedagogicalSettingsIn(BaseModel):
    difficulty: Difficulty = "intermediario"
    question_style: Literal["conceitual", "pratico", "estudo_de_caso", "misto"] = "misto"
    question_format: Literal["multipla_escolha"] = "multipla_escolha"
    question_count: int = Field(5, ge=1, le=20)
    priority_topics: list[str] = Field(default_factory=list, max_length=20)
    assessment_topics: list[str] = Field(default_factory=list, max_length=20)
    summary_tone: Literal["neutro", "didatico", "formal"] = "didatico"
    summary_depth: Literal["topicos_diretos", "explicativo", "mapa_conceitual"] = "topicos_diretos"
    custom_instructions: str = Field("", max_length=2000)


class PedagogicalSettings(PedagogicalSettingsIn):
    discipline_id: str
    updated_at: str | None = None


# --------------------------------------------------------------------------- IA aluno


OptionKey = Literal["A", "B", "C", "D"]
QuizType = Literal["regular", "private_review"]
QuizCategory = Literal["PROFESSOR", "PERSONAL", "ADAPTIVE_REVIEW"]
QuestionStyle = Literal["conceitual", "pratico", "estudo_de_caso", "misto"]


class QuizChatOption(BaseModel):
    key: OptionKey
    text: str


class QuizChatContext(BaseModel):
    quiz_id: str
    outcome_id: str | None = None
    topic_name: str
    statement: str
    options: list[QuizChatOption] = []
    quiz_finished: bool = False


class ChatRequest(BaseModel):
    ra: str = RA
    discipline_id: str
    question: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = None
    outcome_id: str | None = None
    quiz_context: QuizChatContext | None = None


class ChatResponse(BaseModel):
    conversation_id: str
    answer: str
    grounded: bool
    refusal: bool
    references: list[Reference] = []


class SummaryRequest(BaseModel):
    ra: str = RA
    discipline_id: str
    outcome_id: str | None = None
    material_ids: list[str] = Field(default_factory=list, max_length=10)
    topic: str | None = Field(None, max_length=200)


class SummaryItem(BaseModel):
    text: str
    references: list[Reference] = []


class SummarySection(BaseModel):
    heading: str
    items: list[SummaryItem]


class SummaryResponse(BaseModel):
    summary_id: str
    title: str
    scope_label: str
    sections: list[SummarySection]
    created_at: str
    cached: bool = False


# --------------------------------------------------------------------------- simulados


class Option(BaseModel):
    key: OptionKey
    text: str


class QuestionPublic(BaseModel):
    question_id: str
    topic_id: str
    topic_name: str
    difficulty: Difficulty
    statement: str
    options: list[Option] = Field(min_length=4, max_length=4)


class QuestionFull(QuestionPublic):
    correct_option: OptionKey
    explanation: str
    references: list[Reference] = []


class QuizGenerateRequest(BaseModel):
    discipline_id: str
    outcome_id: str | None = None
    material_ids: list[str] = Field(default_factory=list, max_length=10)
    ra: str | None = None  # ausente = gerado pelo professor (PROFESSOR); com ra = gerado pelo aluno (PERSONAL)
    question_count: int | None = Field(None, ge=1, le=20)
    difficulty: Difficulty | None = None
    question_style: QuestionStyle | None = None
    topic_names: list[str] = []


class QuizPublic(BaseModel):
    quiz_id: str
    discipline_id: str
    outcome_id: str | None = None
    quiz_type: QuizType = "regular"
    category: QuizCategory = "PROFESSOR"
    source_quiz_id: str | None = None
    title: str
    created_by: Literal["professor", "student"]
    difficulty: Difficulty = "intermediario"
    questions: list[QuestionPublic]
    created_at: str


class QuizProgressIn(BaseModel):
    ra: str = RA
    current_index: int = Field(ge=0)
    chat_conversation_id: str | None = None


class QuizProgress(BaseModel):
    quiz_id: str
    ra: str
    current_index: int = 0
    chat_conversation_id: str | None = None
    started_at: str
    last_activity_at: str


class QuizSummary(BaseModel):
    quiz_id: str
    title: str
    outcome_id: str | None
    material_ids: list[str] = []
    quiz_type: QuizType
    category: QuizCategory = "PROFESSOR"
    created_by: Literal["professor", "student"]
    question_count: int
    difficulty: Difficulty
    topics: list[str] = []
    attempts: int = 0
    avg_accuracy: float | None = None
    my_status: Literal["not_started", "in_progress", "completed"] | None = None
    my_accuracy: float | None = None
    correct_count: int | None = None
    answered_count: int = 0
    source_quiz_id: str | None = None
    source_title: str | None = None
    last_activity_at: str | None = None
    created_at: str


class TeacherQuestion(QuestionFull):
    answered: int
    error_rate: float | None


class TeacherQuiz(BaseModel):
    quiz_id: str
    title: str
    outcome_id: str | None
    created_by: Literal["professor", "student"]
    attempts: int
    avg_accuracy: float | None
    questions: list[TeacherQuestion]
    created_at: str


class AnswerRequest(BaseModel):
    ra: str = RA
    question_id: str
    selected_option: OptionKey


class AnswerResult(BaseModel):
    question_id: str
    selected_option: OptionKey
    correct: bool
    correct_option: OptionKey
    explanation: str
    references: list[Reference] = []


class QuizStudentView(QuizPublic):
    """Simulado + respostas já travadas do aluno (retomar, questão anterior) + progresso + tentativa, se concluída."""

    answers: list[AnswerResult] = []
    attempt_id: str | None = None
    current_index: int = 0
    chat_conversation_id: str | None = None
    chat_messages: list[dict] = []
    started_at: str | None = None
    last_activity_at: str | None = None


class SubmitAnswer(BaseModel):
    question_id: str
    selected_option: OptionKey


class SubmitRequest(BaseModel):
    ra: str = RA
    quiz_id: str
    answers: list[SubmitAnswer] = Field(default_factory=list, max_length=20)
    client_attempt_id: str | None = None


class TopicResult(BaseModel):
    topic_id: str
    name: str
    answered: int
    correct: int
    error_rate: float


class AttemptQuestion(QuestionFull):
    selected_option: OptionKey | None
    correct: bool


class TopicEvolution(BaseModel):
    topic_id: str
    topic_name: str
    initial_accuracy: float
    latest_accuracy: float
    delta: float
    attempts_count: int
    needs_attention: bool


class AttemptResult(BaseModel):
    attempt_id: str
    quiz_id: str
    quiz_type: QuizType
    ra: str
    discipline_id: str
    correct_count: int
    incorrect_count: int
    accuracy: float
    topic_results: list[TopicResult]
    questions: list[AttemptQuestion]
    weak_topics: list[str]
    topic_evolution: list[TopicEvolution] = []
    completed_at: str
    duplicate: bool = False


class RecommendedReview(BaseModel):
    source_quiz_id: str
    source_title: str
    source_quiz_type: QuizType
    outcome_id: str | None = None
    accuracy: float
    incorrect_count: int
    weak_topic_names: list[str]
    completed_at: str


class AdaptiveReviewItem(BaseModel):
    quiz_id: str
    title: str
    outcome_id: str | None = None
    source_quiz_id: str | None = None
    difficulty: Difficulty
    question_count: int
    answered_count: int = 0
    topics: list[str]
    status: Literal["not_started", "in_progress", "completed"]
    accuracy: float | None = None
    correct_count: int | None = None
    incorrect_count: int | None = None
    still_weak_topics: list[str] = []
    created_at: str
    completed_at: str | None = None


class AdaptiveReviewsOverview(BaseModel):
    discipline_id: str
    recommended: list[RecommendedReview]
    pending: list[AdaptiveReviewItem]
    completed: list[AdaptiveReviewItem]
    attention_topics: list[TopicEvolution]
    topic_evolution: list[TopicEvolution]


class ReviewRequest(BaseModel):
    ra: str = RA


# --------------------------------------------------------------------------- professor


class TopicStat(BaseModel):
    topic_id: str
    name: str
    answered: int
    incorrect: int
    error_rate: float
    severity: Literal["critical", "attention", "ok"]
    low_sample: bool


class QuestionStat(BaseModel):
    quiz_id: str
    question_id: str
    label: str
    answered: int
    error_rate: float


class StudentStat(BaseModel):
    ra: str
    name: str
    completed_quizzes: int
    accuracy: float
    main_difficulty: str | None


class Analytics(BaseModel):
    discipline_id: str
    filters: dict
    participants: int
    enrolled: int
    completed_quizzes: int
    answers: int
    accuracy: float
    error_rate: float
    topics: list[TopicStat]
    questions: list[QuestionStat]
    students: list[StudentStat]
    critical_topic: TopicStat | None
    has_demo_data: bool
    updated_at: str


class InsightRequest(BaseModel):
    outcome_id: str | None = None
    quiz_id: str | None = None


class Insight(BaseModel):
    title: str
    text: str
    topic_ids: list[str] = []
    material_refs: list[Reference] = []


class InsightResponse(BaseModel):
    insights: list[Insight]
    sample_warning: str | None
    based_on: dict
    generated_at: str


CurationStatus = Literal["new", "saved", "approved", "incorporated", "discarded"]
CurationPurpose = Literal[
    "atualizacao_conceito",
    "pesquisa_recente",
    "material_complementar",
    "aplicacao_pratica",
    "reforco_pedagogico",
    "possivel_desatualizacao",
]


class CurationRecommendation(BaseModel):
    recommendation_id: str
    discipline_id: str
    outcome_id: str | None = None
    topic: str
    title: str
    authors: str
    published_date: str
    year: int | None = None
    material_type: str
    source_name: str
    source_api: Literal["openalex", "crossref"]
    language: str = "en"
    peer_reviewed: bool = False
    open_access: bool = False
    abstract_only: bool = True
    summary: str
    justification: str
    classroom_application: str
    relation_to_current_materials: str
    divergence_note: str | None = None
    purpose: CurationPurpose = "material_complementar"
    driven_by_difficulty: bool = False
    url: str
    doi: str | None = None
    pdf_url: str | None = None
    status: CurationStatus = "new"
    approved_at: str | None = None
    incorporated_material_id: str | None = None
    ai_authorized: bool = False
    created_at: str = Field(default_factory=now_iso)
    updated_at: str | None = None


class CurationSearchRequest(BaseModel):
    outcome_id: str | None = None
    query: str | None = Field(default=None, max_length=200)


class CurationSearchResponse(BaseModel):
    recommendations: list[CurationRecommendation]
    searched_queries: list[str]
    sources_checked: list[str]
    warnings: list[str] = []


class CurationActionRequest(BaseModel):
    action: Literal["save", "discard", "approve", "add_to_modules", "authorize_ai", "restore"]
    outcome_id: str | None = None


# --------------------------------------------------------------------------- integração


class PerformanceTopic(BaseModel):
    topic_id: str
    name: str
    answered: int
    correct: int
    error_rate: float


class StudentPerformance(BaseModel):
    ra: str
    discipline_id: str
    discipline_name: str
    completed_quizzes: int
    total_questions: int
    correct_answers: int
    incorrect_answers: int
    accuracy: float
    error_rate: float
    topics: list[PerformanceTopic]
    recommended_topics: list[str]
    assessment_type: Literal["formative"] = "formative"
    source: Literal["PUCSmart"] = "PUCSmart"
    integration_mode: Literal["demo"] = "demo"
