// Cliente HTTP único. O navegador só fala com /api (nunca com o Gemini).
import type {
  AnswerResult, AttemptResult, Analytics, ChatResponse, Discipline, DisciplineDetail, InsightResponse,
  LearningOutcome, Material, PedagogicalSettings, QuizPublic, Student, SummaryResponse, OptionKey,
  QuizStudentView, QuizSummary, TeacherQuiz, Reference, Difficulty, Conversation, SummaryHistoryItem,
  AdaptiveReviewsOverview, QuestionStyle, QuizChatContext, QuizProgress,
  CurationRecommendation, CurationSearchResponse, CurationAction,
} from '../types/api'

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError(0, 'Sem conexão com o servidor. Verifique se o backend está rodando.')
  }
  if (res.status === 204) return undefined as T
  const body = await res.json().catch(() => null)
  if (!res.ok) {
    const detail = body?.detail
    const msg = typeof detail === 'string' ? detail : Array.isArray(detail) ? 'Dados inválidos.' : `Erro ${res.status}`
    throw new ApiError(res.status, msg)
  }
  return body as T
}

const json = (method: string, data: unknown): RequestInit => ({
  method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
})
const q = (params: Record<string, string | null | undefined>) => {
  const s = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]).toString()
  return s ? `?${s}` : ''
}

export const api = {
  health: () => request<{ status: string; data_backend: string; storage_backend: string; model: string }>('/api/health'),

  // acadêmico
  student: (ra: string) => request<Student>(`/api/students/${encodeURIComponent(ra)}`),
  studentDisciplines: (ra: string) => request<Discipline[]>(`/api/students/${encodeURIComponent(ra)}/disciplines`),
  disciplines: () => request<Discipline[]>('/api/disciplines'),
  discipline: (id: string, ra?: string) => request<DisciplineDetail>(`/api/disciplines/${id}${q({ ra })}`),
  outcomes: (id: string, ra?: string) => request<LearningOutcome[]>(`/api/disciplines/${id}/outcomes${q({ ra })}`),

  // materiais
  materials: (id: string, opts: { ra?: string; outcome_id?: string } = {}) =>
    request<Material[]>(`/api/disciplines/${id}/materials${q(opts)}`),
  uploadMaterials: (
    id: string,
    outcomeId: string | null,
    files: File[],
    opts: { module_id?: string; module_name?: string; ai_enabled?: boolean } = {},
  ) => {
    const fd = new FormData()
    if (outcomeId) fd.append('outcome_id', outcomeId)
    if (opts.module_id) fd.append('module_id', opts.module_id)
    if (opts.module_name) fd.append('module_name', opts.module_name)
    fd.append('ai_enabled', String(opts.ai_enabled ?? true))
    files.forEach((f) => fd.append('files', f))
    return request<Material[]>(`/api/disciplines/${id}/materials`, { method: 'POST', body: fd })
  },
  updateMaterial: (
    id: string,
    materialId: string,
    patch: { outcome_id?: string | null; module_id?: string | null; module_name?: string | null; ai_enabled?: boolean },
  ) => request<Material>(`/api/disciplines/${id}/materials/${materialId}`, json('PATCH', patch)),
  replaceMaterialFile: (id: string, materialId: string, file: File) => {
    const fd = new FormData()
    fd.append('file', file)
    return request<Material>(`/api/disciplines/${id}/materials/${materialId}/file`, { method: 'PUT', body: fd })
  },
  deleteMaterial: (id: string, materialId: string) =>
    request<void>(`/api/disciplines/${id}/materials/${materialId}`, { method: 'DELETE' }),
  viewerUrl: (materialId: string, ra?: string, page?: number) =>
    `/api/materials/${materialId}/view${q({ ra })}${page ? `#page=${page}` : ''}`,
  /** Abre a fonte original na página citada (respeitando o vínculo do aluno). */
  openReference: (r: Reference, ra?: string) =>
    window.open(api.viewerUrl(r.document_id, ra, r.page), '_blank', 'noopener'),

  // parâmetros
  settings: (id: string) => request<PedagogicalSettings>(`/api/disciplines/${id}/settings`),
  saveSettings: (id: string, s: Omit<PedagogicalSettings, 'discipline_id' | 'updated_at'>) =>
    request<PedagogicalSettings>(`/api/disciplines/${id}/settings`, json('PUT', s)),

  // IA
  chat: (b: {
    ra: string; discipline_id: string; question: string; conversation_id?: string | null
    outcome_id?: string | null; quiz_context?: QuizChatContext | null
  }) => request<ChatResponse>('/api/ai/chat', json('POST', b)),
  chats: (ra: string, disciplineId: string) =>
    request<Conversation[]>(`/api/students/${encodeURIComponent(ra)}/chats${q({ discipline_id: disciplineId })}`),
  summary: (b: { ra: string; discipline_id: string; outcome_id?: string | null; material_ids?: string[]; topic?: string }) =>
    request<SummaryResponse>('/api/ai/summary', json('POST', b)),
  summaries: (ra: string, disciplineId: string, outcomeId?: string) =>
    request<SummaryHistoryItem[]>(`/api/students/${encodeURIComponent(ra)}/summaries${q({ discipline_id: disciplineId, outcome_id: outcomeId })}`),
  summaryById: (id: string, ra: string) => request<SummaryResponse>(`/api/summaries/${id}${q({ ra })}`),
  generateQuiz: (b: {
    discipline_id: string; outcome_id?: string | null; material_ids?: string[]; ra?: string
    question_count?: number; difficulty?: Difficulty; question_style?: QuestionStyle; topic_names?: string[]
  }) => request<QuizPublic>('/api/ai/quiz', json('POST', b)),

  // simulados
  quizzes: (id: string, f: { ra?: string; outcome_id?: string } = {}) =>
    request<QuizSummary[]>(`/api/disciplines/${id}/quizzes${q(f)}`),
  quiz: (quizId: string, ra: string) => request<QuizStudentView>(`/api/quizzes/${quizId}${q({ ra })}`),
  teacherQuiz: (quizId: string) => request<TeacherQuiz>(`/api/quizzes/${quizId}/teacher`),
  answer: (quizId: string, b: { ra: string; question_id: string; selected_option: OptionKey }) =>
    request<AnswerResult>(`/api/quiz/${quizId}/answer`, json('POST', b)),
  saveProgress: (quizId: string, b: { ra: string; current_index: number; chat_conversation_id?: string | null }) =>
    request<QuizProgress>(`/api/quiz/${quizId}/progress`, json('PUT', b)),
  submit: (b: { ra: string; quiz_id: string; client_attempt_id?: string }) =>
    request<AttemptResult>('/api/quiz/submit', json('POST', b)),
  review: (quizId: string, ra: string) => request<QuizPublic>(`/api/quiz/${quizId}/review`, json('POST', { ra })),
  adaptiveReviews: (ra: string, disciplineId: string) =>
    request<AdaptiveReviewsOverview>(`/api/students/${encodeURIComponent(ra)}/adaptive-reviews${q({ discipline_id: disciplineId })}`),

  // professor
  analytics: (id: string, f: { outcome_id?: string; quiz_id?: string } = {}) =>
    request<Analytics>(`/api/disciplines/${id}/analytics${q(f)}`),
  insight: (id: string, f: { outcome_id?: string; quiz_id?: string } = {}) =>
    request<InsightResponse>(`/api/disciplines/${id}/insight`, json('POST', f)),
  curationList: (id: string) => request<CurationRecommendation[]>(`/api/disciplines/${id}/curation`),
  curationSearch: (id: string, body: { outcome_id?: string | null; query?: string | null }) =>
    request<CurationSearchResponse>(`/api/disciplines/${id}/curation/search`, json('POST', body)),
  curationAction: (id: string, recommendationId: string, body: { action: CurationAction; outcome_id?: string | null }) =>
    request<CurationRecommendation>(`/api/disciplines/${id}/curation/${recommendationId}`, json('PATCH', body)),
}
