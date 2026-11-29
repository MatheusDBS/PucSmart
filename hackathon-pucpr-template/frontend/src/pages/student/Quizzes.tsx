// Aluno · Simulados: 3 categorias (Professor, Pessoais, Revisão), filtro por status, progresso e criação pessoal.
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Clock, Loader2, Lock, Plus, Sparkles, TrendingUp } from 'lucide-react'
import { Modal } from '../../components/Overlay'
import { Button, Card, Chip, EmptyState, ErrorState, Loading } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { Difficulty, QuestionStyle, QuizCategory, QuizSummary } from '../../types/api'
import { useStudentCtx } from './StudentLayout'

const LEVEL: Record<Difficulty, string> = { basico: 'Fácil', intermediario: 'Médio', avancado: 'Difícil' }
const STYLES: [QuestionStyle, string][] = [
  ['misto', 'Misto'],
  ['conceitual', 'Conceitual'],
  ['pratico', 'Prático'],
  ['estudo_de_caso', 'Estudo de caso'],
]
type StatusFilter = 'all' | 'not_started' | 'in_progress' | 'completed'

const CATEGORIES: { key: QuizCategory; label: string }[] = [
  { key: 'PROFESSOR', label: 'Simulados do Professor' },
  { key: 'PERSONAL', label: 'Simulados Pessoais' },
  { key: 'ADAPTIVE_REVIEW', label: 'Simulados de Revisão' },
]

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: 'all', label: 'Todos' },
  { key: 'not_started', label: 'Não iniciados' },
  { key: 'in_progress', label: 'Em andamento' },
  { key: 'completed', label: 'Concluídos' },
]

function sortPrioritizingInProgress(items: QuizSummary[]) {
  const rank = (s: QuizSummary['my_status']) => (s === 'in_progress' ? 0 : s === 'not_started' ? 1 : 2)
  return [...items].sort((a, b) => rank(a.my_status) - rank(b.my_status))
}

export default function Quizzes() {
  const { student, discipline } = useStudentCtx()
  const nav = useNavigate()
  const did = discipline.discipline_id
  const quizzes = useApi(() => api.quizzes(did, { ra: student.ra }), [did, student.ra])
  const adaptive = useApi(() => api.adaptiveReviews(student.ra, did), [did, student.ra])
  const mats = useApi(() => api.materials(did, { ra: student.ra }), [did, student.ra])

  const [category, setCategory] = useState<QuizCategory>('PROFESSOR')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [showCreate, setShowCreate] = useState(false)
  const [genReviewId, setGenReviewId] = useState<string | null>(null)
  const [err, setErr] = useState<string | null>(null)

  const list = useMemo(() => quizzes.data ?? [], [quizzes.data])
  const filtered = useMemo(() => {
    const byCat = list.filter((q) => (q.category ?? (q.quiz_type === 'private_review' ? 'ADAPTIVE_REVIEW' : q.created_by === 'student' ? 'PERSONAL' : 'PROFESSOR')) === category)
    const byStatus = statusFilter === 'all' ? byCat : byCat.filter((q) => q.my_status === statusFilter)
    return sortPrioritizingInProgress(byStatus)
  }, [list, category, statusFilter])

  async function generateAdaptive(sourceQuizId: string) {
    setGenReviewId(sourceQuizId)
    setErr(null)
    try {
      const q = await api.review(sourceQuizId, student.ra)
      nav(q.quiz_id)
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setGenReviewId(null)
    }
  }

  return (
    <div className="space-y-5">
      {/* Navegação segmentada + ação de simulado pessoal */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap rounded-full border border-line bg-white p-1 text-sm" role="tablist" aria-label="Categorias de simulados">
          {CATEGORIES.map((c) => {
            const active = category === c.key
            const count = list.filter((q) => (q.category ?? (q.quiz_type === 'private_review' ? 'ADAPTIVE_REVIEW' : q.created_by === 'student' ? 'PERSONAL' : 'PROFESSOR')) === c.key).length
            return (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(c.key)}
                className={`rounded-full px-4 py-1.5 text-xs font-medium transition sm:text-sm ${
                  active ? 'bg-rail-dark font-semibold text-white' : 'text-muted hover:text-ink'
                }`}
              >
                {c.label} {count > 0 && <span className={`ml-1 ${active ? 'text-white/80' : 'text-muted'}`}>({count})</span>}
              </button>
            )
          })}
        </div>

        {category === 'PERSONAL' && (
          <Button className="ml-auto" onClick={() => setShowCreate(true)}>
            <Plus size={14} /> Criar simulado pessoal
          </Button>
        )}
      </div>

      {/* Filtro secundário por status */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-muted">Status:</span>
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            onClick={() => setStatusFilter(f.key)}
            className={`rounded-full border px-3 py-1 text-xs transition ${
              statusFilter === f.key
                ? 'border-brand bg-brand-soft font-semibold text-brand'
                : 'border-line bg-white text-muted hover:text-ink'
            }`}
          >
            {f.label}
          </button>
        ))}
        {category !== 'PROFESSOR' && (
          <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted">
            <Lock size={12} /> Resultados privados: não entram nos relatórios do professor.
          </span>
        )}
      </div>

      {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      {quizzes.loading && !quizzes.data && <Loading label="Carregando simulados…" />}
      {quizzes.error && <ErrorState message={quizzes.error} onRetry={quizzes.reload} />}

      {/* Recomendações pendentes na categoria Simulados de Revisão */}
      {category === 'ADAPTIVE_REVIEW' && adaptive.data && adaptive.data.recommended.length > 0 && statusFilter === 'all' && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
            <Sparkles size={13} className="text-brand" /> Revisões recomendadas pela IA
          </h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {adaptive.data.recommended.map((r) => (
              <Card key={r.source_quiz_id} className="border-[#D8C8F5] bg-[#F7F2FF] p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{r.source_title}</p>
                    <p className="text-xs text-muted">
                      {discipline.name}{r.outcome_id ? ` • ${r.outcome_id}` : ''} • {r.incorrect_count} {r.incorrect_count === 1 ? 'erro' : 'erros'} ({r.accuracy}%)
                    </p>
                  </div>
                  <Chip tone="warning">Revisão recomendada</Chip>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {r.weak_topic_names.map((t) => <Chip key={t} tone="brand">{t}</Chip>)}
                </div>
                <div className="mt-3 flex justify-end">
                  <Button disabled={genReviewId === r.source_quiz_id} onClick={() => generateAdaptive(r.source_quiz_id)}>
                    {genReviewId === r.source_quiz_id ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                    {genReviewId === r.source_quiz_id ? 'Gerando revisão…' : 'Gerar revisão personalizada'}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Listagem padronizada de cards da categoria selecionada */}
      {quizzes.data && filtered.length === 0 && !(category === 'ADAPTIVE_REVIEW' && adaptive.data?.recommended.length) && (
        <EmptyState
          title={
            category === 'PROFESSOR'
              ? 'Nenhum simulado do professor neste filtro.'
              : category === 'PERSONAL'
                ? 'Você ainda não criou simulados pessoais neste filtro.'
                : 'Nenhuma revisão adaptativa neste filtro.'
          }
          hint={
            category === 'PROFESSOR'
              ? 'Quando o professor publicar um simulado, ele aparecerá aqui.'
              : category === 'PERSONAL'
                ? 'Clique em "Criar simulado pessoal" para praticar com os materiais autorizados.'
                : 'Ao finalizar simulados com erros, a IA recomendará revisões personalizadas aqui.'
          }
        />
      )}

      {filtered.length > 0 && (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((q) => (
            <QuizCard
              key={q.quiz_id}
              q={q}
              disciplineName={discipline.name}
              onOpen={() => nav(q.quiz_id)}
            />
          ))}
        </div>
      )}

      {/* Evolução individual e conteúdos de atenção na aba Simulados de Revisão */}
      {category === 'ADAPTIVE_REVIEW' && adaptive.data && (adaptive.data.attention_topics.length > 0 || adaptive.data.topic_evolution.length > 0) && (
        <Card className="p-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                <AlertTriangle size={13} className="text-amber-600" /> Conteúdos que precisam de atenção
              </h3>
              {adaptive.data.attention_topics.length === 0 ? (
                <p className="flex items-center gap-1.5 text-xs text-green-700">
                  <CheckCircle2 size={13} /> Todos os tópicos praticados estão acima de 70%.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {adaptive.data.attention_topics.map((t) => (
                    <Chip key={t.topic_id} tone="warning">{t.topic_name} ({t.latest_accuracy}%)</Chip>
                  ))}
                </div>
              )}
            </div>
            <div>
              <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                <TrendingUp size={13} className="text-brand" /> Evolução individual por tópico
              </h3>
              <div className="space-y-1.5 text-xs">
                {adaptive.data.topic_evolution.map((e) => (
                  <div key={e.topic_id} className="flex items-center justify-between gap-2">
                    <span className="truncate font-medium">{e.topic_name}</span>
                    <span className="shrink-0 text-muted">
                      {e.initial_accuracy}% → <b className="text-ink">{e.latest_accuracy}%</b>{' '}
                      <span className={e.delta > 0 ? 'text-green-700' : e.delta < 0 ? 'text-red-700' : ''}>
                        ({e.delta > 0 ? `+${e.delta}%` : `${e.delta}%`})
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Card>
      )}

      {showCreate && (
        <CreatePersonalQuizModal
          disciplineId={did}
          ra={student.ra}
          outcomes={discipline.outcomes}
          materials={(mats.data ?? []).filter((m) => m.processing_status === 'ready')}
          onClose={() => setShowCreate(false)}
          onCreated={(quizId) => {
            setShowCreate(false)
            nav(quizId)
          }}
        />
      )}
    </div>
  )
}

function QuizCard({ q, disciplineName, onOpen }: { q: QuizSummary; disciplineName: string; onOpen: () => void }) {
  const status = q.my_status ?? 'not_started'
  const answered = q.answered_count ?? 0
  const total = q.question_count || 1
  const pct = Math.min(100, Math.round((answered / total) * 100))

  const actionLabel =
    status === 'completed'
      ? 'Visualizar resultado'
      : status === 'in_progress'
        ? 'Continuar simulado'
        : 'Iniciar simulado'

  return (
    <Card className="flex flex-col justify-between p-4">
      <div>
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-snug">{q.title}</p>
            <p className="mt-0.5 text-xs text-muted">
              {disciplineName}{q.outcome_id ? ` • ${q.outcome_id}` : ''} • {q.question_count} questões • Nível {LEVEL[q.difficulty] ?? q.difficulty}
            </p>
          </div>
          {status === 'completed' ? (
            <Chip tone={(q.my_accuracy ?? 0) >= 70 ? 'success' : 'warning'}>{q.my_accuracy}%</Chip>
          ) : status === 'in_progress' ? (
            <Chip tone="warning">Em andamento</Chip>
          ) : (
            <Chip>Não iniciado</Chip>
          )}
        </div>

        {q.source_title && (
          <p className="mt-1.5 text-xs text-muted">
            Origem: <span className="font-medium text-ink/80">{q.source_title}</span>
          </p>
        )}

        <div className="mt-2 flex flex-wrap gap-1.5">
          {q.topics.slice(0, 4).map((t) => <Chip key={t} tone="brand">{t}</Chip>)}
        </div>

        {status === 'in_progress' && (
          <div className="mt-3 space-y-1">
            <div className="flex justify-between text-[11px] text-muted">
              <span>{answered} de {q.question_count} respondidas</span>
              {q.last_activity_at && (
                <span className="inline-flex items-center gap-1">
                  <Clock size={11} /> {new Date(q.last_activity_at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}
                </span>
              )}
            </div>
            <div className="h-1.5 rounded-full bg-surface">
              <div className="h-1.5 rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
            </div>
          </div>
        )}

        {status === 'completed' && (
          <p className="mt-2.5 text-xs text-muted">
            Aproveitamento: <b className="text-ink">{q.my_accuracy}%</b>
            {q.correct_count !== null && q.correct_count !== undefined && ` (${q.correct_count}/${q.question_count} acertos)`}
          </p>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[11px] text-muted">
          Criado em {new Date(q.created_at).toLocaleDateString('pt-BR')}
        </span>
        <Button variant={status === 'completed' ? 'outline' : 'primary'} onClick={onOpen}>
          {actionLabel} →
        </Button>
      </div>
    </Card>
  )
}

function CreatePersonalQuizModal({
  disciplineId,
  ra,
  outcomes,
  materials,
  onClose,
  onCreated,
}: {
  disciplineId: string
  ra: string
  outcomes: { outcome_id: string; name: string }[]
  materials: { material_id: string; outcome_id: string | null; filename: string }[]
  onClose: () => void
  onCreated: (quizId: string) => void
}) {
  const [outcomeId, setOutcomeId] = useState(outcomes[0]?.outcome_id ?? '')
  const [materialId, setMaterialId] = useState('')
  const [difficulty, setDifficulty] = useState<Difficulty>('intermediario')
  const [questionCount, setQuestionCount] = useState(5)
  const [questionStyle, setQuestionStyle] = useState<QuestionStyle>('misto')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  const scopedMaterials = materials.filter((m) => !outcomeId || m.outcome_id === outcomeId)

  async function submit() {
    if (busy) return
    setBusy(true)
    setErr(null)
    try {
      const q = await api.generateQuiz({
        discipline_id: disciplineId,
        ra,
        outcome_id: outcomeId || null,
        material_ids: materialId ? [materialId] : [],
        difficulty,
        question_count: questionCount,
        question_style: questionStyle,
      })
      onCreated(q.quiz_id)
    } catch (e) {
      setErr((e as Error).message || 'Não foi possível gerar o simulado pessoal.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Criar simulado pessoal"
      onClose={onClose}
      footer={(
        <>
          <Button variant="outline" disabled={busy} onClick={onClose}>Cancelar</Button>
          <Button disabled={busy || (!outcomeId && !materialId)} onClick={submit}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
            {busy ? 'Gerando questões com a IA…' : 'Gerar simulado'}
          </Button>
        </>
      )}
    >
      <div className="space-y-4 text-sm">
        <p className="text-xs text-muted">
          Simulado privado para seus estudos, utilizando exclusivamente os materiais autorizados da disciplina.
        </p>

        <label className="block text-xs font-medium text-muted">
          Resultado de Aprendizagem (RA)
          <select
            value={outcomeId}
            onChange={(e) => { setOutcomeId(e.target.value); setMaterialId('') }}
            className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink"
          >
            {outcomes.map((o) => (
              <option key={o.outcome_id} value={o.outcome_id}>{o.outcome_id} — {o.name}</option>
            ))}
          </select>
        </label>

        {scopedMaterials.length > 0 && (
          <label className="block text-xs font-medium text-muted">
            Conteúdo / Material específico (opcional)
            <select
              value={materialId}
              onChange={(e) => setMaterialId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink"
            >
              <option value="">Todos os materiais do {outcomeId}</option>
              {scopedMaterials.map((m) => (
                <option key={m.material_id} value={m.material_id}>{m.filename}</option>
              ))}
            </select>
          </label>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <label className="block text-xs font-medium text-muted">
            Dificuldade
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
              className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink"
            >
              <option value="basico">Fácil</option>
              <option value="intermediario">Médio</option>
              <option value="avancado">Difícil</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-muted">
            Questões
            <input
              type="number"
              min={1}
              max={10}
              value={questionCount}
              onChange={(e) => setQuestionCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
              className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink"
            />
          </label>

          <label className="block text-xs font-medium text-muted">
            Estilo
            <select
              value={questionStyle}
              onChange={(e) => setQuestionStyle(e.target.value as QuestionStyle)}
              className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink"
            >
              {STYLES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
          </label>
        </div>

        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
      </div>
    </Modal>
  )
}
