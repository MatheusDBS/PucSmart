// Espelho de app/models.py — contrato em docs/API.md. Mudou? Avise a equipe e atualize os três.

export type Difficulty = 'basico' | 'intermediario' | 'avancado'
export type OptionKey = 'A' | 'B' | 'C' | 'D'
export type QuizType = 'regular' | 'private_review'
export type QuizCategory = 'PROFESSOR' | 'PERSONAL' | 'ADAPTIVE_REVIEW'
export type QuestionStyle = 'conceitual' | 'pratico' | 'estudo_de_caso' | 'misto'
export type ProcessingStatus = 'processing' | 'ready' | 'no_text' | 'error'
export type SyncStatus = 'synced' | 'indexing' | 'empty' | 'error'

export interface Student { ra: string; name: string; discipline_ids: string[] }

export interface Discipline {
  discipline_id: string; name: string; class_name: string; term: string
  professor_id: string; professor_name: string; description: string; demo: boolean
}

/** RA = Resultado de Aprendizagem (RA1, RA2…) — não confundir com a matrícula do aluno. */
export interface LearningOutcome {
  outcome_id: string; discipline_id: string; name: string; description: string
  order: number; material_count: number; quiz_count: number; sync_status: SyncStatus
}

export interface DisciplineDetail extends Discipline {
  outcomes: LearningOutcome[]; assessment_topics: string[]
}

export interface Material {
  material_id: string; discipline_id: string; outcome_id: string | null
  module_id: string | null; module_name: string | null; ai_enabled: boolean
  filename: string; page_count: number; processing_status: ProcessingStatus; error: string | null
  chunk_count: number; created_at: string; updated_at: string | null
}

export interface Reference {
  document_id: string; filename: string; page: number; chunk_id: string; excerpt: string; viewer_url: string
}

export interface PedagogicalSettings {
  discipline_id: string
  difficulty: Difficulty
  question_style: 'conceitual' | 'pratico' | 'estudo_de_caso' | 'misto'
  question_format: 'multipla_escolha'
  question_count: number
  priority_topics: string[]
  assessment_topics: string[]
  summary_tone: 'neutro' | 'didatico' | 'formal'
  summary_depth: 'topicos_diretos' | 'explicativo' | 'mapa_conceitual'
  custom_instructions: string
  updated_at: string | null
}

export interface ChatResponse {
  conversation_id: string; answer: string; grounded: boolean; refusal: boolean; references: Reference[]
}

export interface SummaryResponse {
  summary_id: string; title: string; scope_label: string; created_at: string; cached: boolean
  sections: { heading: string; items: { text: string; references: Reference[] }[] }[]
}

export interface QuestionPublic {
  question_id: string; topic_id: string; topic_name: string; difficulty: Difficulty
  statement: string; options: { key: OptionKey; text: string }[]
}
export interface QuestionFull extends QuestionPublic {
  correct_option: OptionKey; explanation: string; references: Reference[]
}

export interface QuizPublic {
  quiz_id: string; discipline_id: string; outcome_id: string | null; quiz_type: QuizType
  category: QuizCategory; source_quiz_id: string | null; title: string; created_by: 'professor' | 'student'
  difficulty: Difficulty; questions: QuestionPublic[]; created_at: string
}

export interface QuizChatContext {
  quiz_id: string
  outcome_id?: string | null
  topic_name: string
  statement: string
  options: { key: OptionKey; text: string }[]
  quiz_finished: boolean
}

export interface QuizProgress {
  quiz_id: string; ra: string; current_index: number; chat_conversation_id: string | null
  started_at: string; last_activity_at: string
}

export interface AnswerResult {
  question_id: string; selected_option: OptionKey; correct: boolean
  correct_option: OptionKey; explanation: string; references: Reference[]
}

export interface TopicResult { topic_id: string; name: string; answered: number; correct: number; error_rate: number }

export interface TopicEvolution {
  topic_id: string; topic_name: string; initial_accuracy: number; latest_accuracy: number
  delta: number; attempts_count: number; needs_attention: boolean
}

export interface AttemptResult {
  attempt_id: string; quiz_id: string; quiz_type: QuizType; ra: string; discipline_id: string
  correct_count: number; incorrect_count: number; accuracy: number
  topic_results: TopicResult[]
  questions: (QuestionFull & { selected_option: OptionKey | null; correct: boolean })[]
  weak_topics: string[]; topic_evolution: TopicEvolution[]; completed_at: string; duplicate: boolean
}

export interface RecommendedReview {
  source_quiz_id: string; source_title: string; source_quiz_type: QuizType
  outcome_id: string | null; accuracy: number; incorrect_count: number
  weak_topic_names: string[]; completed_at: string
}

export interface AdaptiveReviewItem {
  quiz_id: string; title: string; outcome_id: string | null; source_quiz_id: string | null
  difficulty: Difficulty; question_count: number; answered_count: number
  topics: string[]; status: 'not_started' | 'in_progress' | 'completed'
  accuracy: number | null; correct_count: number | null; incorrect_count: number | null
  still_weak_topics: string[]; created_at: string; completed_at: string | null
}

export interface AdaptiveReviewsOverview {
  discipline_id: string
  recommended: RecommendedReview[]
  pending: AdaptiveReviewItem[]
  completed: AdaptiveReviewItem[]
  attention_topics: TopicEvolution[]
  topic_evolution: TopicEvolution[]
}

export interface TopicStat {
  topic_id: string; name: string; answered: number; incorrect: number; error_rate: number
  severity: 'critical' | 'attention' | 'ok'; low_sample: boolean
}

export interface Analytics {
  discipline_id: string; filters: { outcome_id: string | null; quiz_id: string | null }
  participants: number; enrolled: number; completed_quizzes: number; answers: number
  accuracy: number; error_rate: number
  topics: TopicStat[]
  questions: { quiz_id: string; question_id: string; label: string; answered: number; error_rate: number }[]
  students: { ra: string; name: string; completed_quizzes: number; accuracy: number; main_difficulty: string | null }[]
  critical_topic: TopicStat | null; has_demo_data: boolean; updated_at: string
}

export interface InsightResponse {
  insights: { title: string; text: string; topic_ids: string[]; material_refs: Reference[] }[]
  sample_warning: string | null; based_on: Record<string, number>; generated_at: string
}

export interface QuizSummary {
  quiz_id: string; title: string; outcome_id: string | null; material_ids: string[]; quiz_type: QuizType
  category: QuizCategory; created_by: 'professor' | 'student'; question_count: number; difficulty: Difficulty
  topics: string[]; attempts: number; avg_accuracy: number | null
  my_status: 'not_started' | 'in_progress' | 'completed' | null; my_accuracy: number | null
  correct_count: number | null; answered_count: number; source_quiz_id: string | null
  source_title: string | null; last_activity_at: string | null; created_at: string
}

export interface QuizStudentView extends QuizPublic {
  answers: AnswerResult[]; attempt_id: string | null
  current_index: number; chat_conversation_id: string | null; chat_messages: ChatMessage[]
  started_at: string | null; last_activity_at: string | null
}

export interface TeacherQuiz {
  quiz_id: string; title: string; outcome_id: string | null; created_by: 'professor' | 'student'
  attempts: number; avg_accuracy: number | null; created_at: string
  questions: (QuestionFull & { answered: number; error_rate: number | null })[]
}

export interface ChatMessage { role: 'user' | 'assistant'; text: string; references: Reference[]; refusal: boolean; at: string }
export interface Conversation { conversation_id: string; title: string; messages: ChatMessage[]; updated_at: string | null }

export interface SummaryHistoryItem {
  summary_id: string; title: string; scope_label: string; outcome_id: string | null
  material_ids: string[]; created_at: string; cited_documents: number
}

export type CurationStatus = 'new' | 'saved' | 'approved' | 'incorporated' | 'discarded'
export type CurationPurpose =
  | 'atualizacao_conceito'
  | 'pesquisa_recente'
  | 'material_complementar'
  | 'aplicacao_pratica'
  | 'reforco_pedagogico'
  | 'possivel_desatualizacao'

export interface CurationRecommendation {
  recommendation_id: string
  discipline_id: string
  outcome_id: string | null
  topic: string
  title: string
  authors: string
  published_date: string
  year: number | null
  material_type: string
  source_name: string
  source_api: 'openalex' | 'crossref'
  language: string
  peer_reviewed: boolean
  open_access: boolean
  abstract_only: boolean
  summary: string
  justification: string
  classroom_application: string
  relation_to_current_materials: string
  divergence_note: string | null
  purpose: CurationPurpose
  driven_by_difficulty: boolean
  url: string
  doi: string | null
  pdf_url: string | null
  status: CurationStatus
  approved_at: string | null
  incorporated_material_id: string | null
  ai_authorized: boolean
  created_at: string
  updated_at: string | null
}

export interface CurationSearchResponse {
  recommendations: CurationRecommendation[]
  searched_queries: string[]
  sources_checked: string[]
  warnings: string[]
}

export type CurationAction = 'save' | 'discard' | 'approve' | 'add_to_modules' | 'authorize_ai' | 'restore'
