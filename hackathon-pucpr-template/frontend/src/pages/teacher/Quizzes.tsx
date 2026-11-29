// Professor · Simulados (nova aba anotada no Figma): regras padrão de simulado (configuração única), gerar simulado
// por RA e curadoria SOMENTE LEITURA. "Salvar regras" e "Gerar" são operações independentes: a geração usa sempre
// as regras PERSISTIDAS. Edição/troca de questões é RF06 (visão futura).
import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Eye, Loader2, Sparkles } from 'lucide-react'
import { Button, Card, Chip, CitationChip, EmptyState, ErrorState, Loading } from '../../components/ui'
import { Modal, Toast } from '../../components/Overlay'
import { useApi } from '../../hooks/useApi'
import { useSettingsForm } from '../../hooks/useSettingsForm'
import { api } from '../../services/api'
import type { Difficulty, PedagogicalSettings } from '../../types/api'
import { useTeacherCtx } from './TeacherLayout'

const LEVELS: [Difficulty, string][] = [['basico', 'Fácil'], ['intermediario', 'Médio'], ['avancado', 'Difícil']]
const LEVEL = Object.fromEntries(LEVELS) as Record<Difficulty, string>
const STYLES: [PedagogicalSettings['question_style'], string][] = [
  ['conceitual', 'Conceitual'], ['pratico', 'Prático'], ['estudo_de_caso', 'Estudo de caso'], ['misto', 'Misto'],
]
const STYLE = Object.fromEntries(STYLES) as Record<PedagogicalSettings['question_style'], string>
const RULE_KEYS = ['difficulty', 'question_style', 'question_count'] as const
const SUCCESS = 'Regras da disciplina salvas com sucesso!'
const fmt = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

export default function TeacherQuizzes() {
  const { discipline, reloadDiscipline, setHasUnsavedChanges } = useTeacherCtx()
  const did = discipline.discipline_id
  const [params, setParams] = useSearchParams()
  const outcomeId = params.get('ra') ?? discipline.outcomes[0]?.outcome_id ?? ''
  const selectedId = params.get('quiz')
  const rules = useSettingsForm(did)
  const list = useApi(() => api.quizzes(did, { outcome_id: outcomeId || undefined }), [did, outcomeId])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [showSaved, setShowSaved] = useState(false)
  const [confirmGen, setConfirmGen] = useState(false)
  const f = rules.form
  const dirty = rules.isDirty([...RULE_KEYS])

  // Avisa ao sair/atualizar a página ou trocar de disciplina com alterações não salvas.
  useEffect(() => {
    setHasUnsavedChanges(dirty)
    return () => setHasUnsavedChanges(false)
  }, [dirty, setHasUnsavedChanges])

  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    Object.entries(patch).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)))
    setParams(next)
  }

  /** Gera usando as regras SALVAS da disciplina (o backend aplica dificuldade, estilo e quantidade persistidos). */
  async function generate() {
    setConfirmGen(false)
    setBusy(true)
    setErr(null)
    try {
      const q = await api.generateQuiz({ discipline_id: did, outcome_id: outcomeId })
      list.reload()
      reloadDiscipline()
      set({ quiz: q.quiz_id })
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function saveThenGenerate() {
    if (await rules.save(SUCCESS)) await generate()
    else setConfirmGen(false)
  }

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-start gap-2">
          <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
            <h1 className="text-lg font-semibold">Regras para Simulados e geração por RA</h1>
            <p className="text-sm text-muted">Regras padrão da disciplina. O simulado gerado é publicado para todos os alunos vinculados.</p>
          </div>
          {f && (dirty
            ? <Chip tone="warning">● Alterações não salvas</Chip>
            : rules.saved?.updated_at
              ? <Chip tone="success">Salvo em {fmt(rules.saved.updated_at)}</Chip>
              : <Chip>Usando padrão do sistema</Chip>)}
        </div>
        {rules.loading && !f && <Loading />}
        {rules.error && <ErrorState message={rules.error} onRetry={rules.reload} />}
        {f && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.3fr)_auto_minmax(200px,1fr)_110px]">
              <label className="text-xs font-medium text-muted">RA
                <select value={outcomeId} onChange={(e) => set({ ra: e.target.value, quiz: null })}
                  className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink">
                  {discipline.outcomes.map((o) => <option key={o.outcome_id} value={o.outcome_id}>{o.outcome_id} — {o.name}</option>)}
                </select>
              </label>
              <div className="text-xs font-medium text-muted">Nível de dificuldade
                <div className="mt-1 flex overflow-hidden rounded-lg border border-line" role="radiogroup" aria-label="Nível de dificuldade">
                  {LEVELS.map(([k, label]) => (
                    <button key={k} role="radio" aria-checked={f.difficulty === k} onClick={() => rules.patch({ difficulty: k })}
                      className={`flex-1 px-4 py-2 text-sm ${f.difficulty === k ? 'bg-brand text-white' : 'bg-white text-ink hover:bg-surface'}`}>{label}</button>
                  ))}
                </div>
              </div>
              <label className="text-xs font-medium text-muted">Estilo das questões
                <select value={f.question_style} onChange={(e) => rules.patch({ question_style: e.target.value as PedagogicalSettings['question_style'] })}
                  className="mt-1 block w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink">
                  {STYLES.map(([k, l]) => <option key={k} value={k}>Múltipla escolha ({l})</option>)}
                </select>
              </label>
              <label className="text-xs font-medium text-muted">Quantidade
                <input type="number" min={1} max={20} value={f.question_count}
                  onChange={(e) => rules.patch({ question_count: Math.max(1, Math.min(20, +e.target.value || 1)) })}
                  className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm text-ink" />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              <Button variant="outline" onClick={() => rules.save(SUCCESS)} disabled={rules.saving || !dirty}>
                {rules.saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                {rules.saving ? 'Salvando…' : 'Salvar regras'}
              </Button>
              <Button variant="outline" onClick={() => setShowSaved(true)}><Eye size={14} /> Visualizar regras salvas</Button>
              <Button className="sm:ml-auto" onClick={() => (dirty ? setConfirmGen(true) : generate())} disabled={busy || rules.saving || !outcomeId}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                {busy ? 'Gerando com IA…' : `Gerar Novo Simulado com IA (${outcomeId})`}
              </Button>
            </div>
            {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          </>
        )}
      </Card>

      {rules.msg && <Toast ok={rules.msg.ok} text={rules.msg.text} onClose={rules.clearMsg} />}

      {showSaved && (
        <Modal title="Regras salvas da disciplina" onClose={() => setShowSaved(false)}
          footer={<Button variant="outline" onClick={() => setShowSaved(false)}>Fechar</Button>}>
          {!rules.saved?.updated_at ? (
            <EmptyState title="Ainda não há regras salvas para esta disciplina."
              hint="Enquanto isso, a geração usa o padrão do sistema (Médio, Misto, 5 questões). Ajuste os campos e clique em Salvar regras." />
          ) : (
            <dl className="divide-y divide-line text-sm">
              {([
                ['Disciplina', `${discipline.name} — ${discipline.class_name}`],
                ['Nível de dificuldade', LEVEL[rules.saved.difficulty]],
                ['Estilo das questões', `Múltipla escolha (${STYLE[rules.saved.question_style]})`],
                ['Quantidade de questões', String(rules.saved.question_count)],
                ['Última atualização', fmt(rules.saved.updated_at)],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex gap-3 py-2"><dt className="w-44 shrink-0 text-muted">{k}</dt><dd className="font-medium">{v}</dd></div>
              ))}
            </dl>
          )}
          <p className="mt-3 rounded-lg bg-ai px-3 py-2 text-xs text-rail">
            Estas regras são aplicadas como padrão em todos os simulados gerados para esta disciplina, em qualquer RA.
          </p>
          {dirty && <p className="mt-2 text-xs text-amber-700">Há alterações nos campos que ainda não foram salvas e não aparecem aqui.</p>}
        </Modal>
      )}

      {confirmGen && rules.saved && (
        <Modal title="Há alterações não salvas" onClose={() => setConfirmGen(false)}
          footer={<>
            <Button variant="outline" onClick={() => setConfirmGen(false)}>Cancelar</Button>
            <Button variant="outline" onClick={generate}>Usar regras salvas</Button>
            <Button onClick={saveThenGenerate} disabled={rules.saving}>
              {rules.saving && <Loader2 size={14} className="animate-spin" />} Salvar e gerar
            </Button>
          </>}>
          <p className="text-sm">
            Você alterou as regras, mas não salvou. O simulado é sempre gerado com as regras <b>salvas</b> da disciplina:
          </p>
          <p className="mt-2 rounded-lg bg-surface px-3 py-2 text-sm">
            {LEVEL[rules.saved.difficulty]} • {STYLE[rules.saved.question_style]} • {rules.saved.question_count} questões
          </p>
          <p className="mt-2 text-sm text-muted">Deseja salvar as alterações antes de gerar, ou gerar com as regras anteriores?</p>
        </Modal>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(280px,380px)_1fr]">
        <div className="space-y-3">
          <h2 className="text-sm font-semibold">Simulados do {outcomeId}</h2>
          {list.loading && !list.data && <Loading />}
          {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
          {list.data?.length === 0 && <EmptyState title="Nenhum simulado neste RA." hint="Gere o primeiro acima." />}
          {list.data?.map((q) => (
            <button key={q.quiz_id} className="block w-full text-left" onClick={() => set({ quiz: q.quiz_id })}>
              <Card className={`p-4 ${selectedId === q.quiz_id ? '!border-brand ring-1 ring-brand' : ''}`}>
                <div className="flex gap-2">
                  <p className="flex-1 font-semibold">{q.title}</p>
                  <Chip tone="success">● Publicado</Chip>
                </div>
                <p className="mt-1 text-xs text-muted">{q.question_count} questões • Nível {LEVEL[q.difficulty]} • {q.created_by === 'professor' ? 'Professor' : 'Gerado por aluno'}</p>
                <p className="mt-2 text-sm"><b>{q.attempts}</b> realizações • Média: <b>{q.avg_accuracy ?? '—'}{q.avg_accuracy != null && '%'}</b></p>
              </Card>
            </button>
          ))}
        </div>
        {selectedId ? <Curation quizId={selectedId} /> : (
          <Card className="grid place-items-center p-10 text-sm text-muted">Selecione um simulado para ver as questões.</Card>
        )}
      </div>
    </div>
  )
}

function Curation({ quizId }: { quizId: string }) {
  const { data, error, loading, reload } = useApi(() => api.teacherQuiz(quizId), [quizId])
  if (loading && !data) return <Loading />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!data) return null
  return (
    <Card className="p-5">
      <h2 className="font-semibold">Curadoria de Questões — {data.title}</h2>
      <p className="mb-4 text-xs text-muted">Somente leitura nesta versão. Edição e troca de questões fazem parte da visão futura.</p>
      <div className="space-y-3">
        {data.questions.map((q, i) => (
          <div key={q.question_id} className="rounded-xl border border-line p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="text-sm font-semibold">Questão {i + 1}</p>
              <Chip tone="ai">{q.topic_name}</Chip>
              {q.error_rate != null
                ? <Chip tone={q.error_rate > 50 ? 'danger' : q.error_rate >= 25 ? 'warning' : 'success'}>{q.error_rate}% erro na turma ({q.answered} resp.)</Chip>
                : <Chip>Sem respostas</Chip>}
            </div>
            <p className="mb-2 text-sm">{q.statement}</p>
            <ul className="mb-2 space-y-0.5 text-xs text-ink/75">{q.options.map((o) => <li key={o.key}>{o.key}) {o.text}</li>)}</ul>
            <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-800">
              <b>Gabarito ({q.correct_option}):</b> {q.explanation}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
              Fonte: {q.references.map((r) => <CitationChip key={r.chunk_id} r={r} onClick={() => api.openReference(r)} />)}
            </div>
          </div>
        ))}
      </div>
    </Card>
  )
}
