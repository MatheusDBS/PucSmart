// Aluno · Simulado interativo + painel lateral do ChatBot + salvamento automático do progresso + resultado.
// O gabarito só chega depois que a resposta é travada no servidor (POST /quiz/{id}/answer).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Check, CheckCircle2, Loader2, Lock, MessageCircle, Sparkles, TrendingUp, X } from 'lucide-react'
import { QuizChatPanel } from '../../components/QuizChatPanel'
import { Button, Card, Chip, CitationChip, EmptyState, ErrorState, Loading } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { AnswerResult, AttemptResult, ChatMessage, OptionKey, QuestionPublic } from '../../types/api'
import { useStudentCtx } from './StudentLayout'

const LEVEL = { basico: 'Fácil', intermediario: 'Médio', avancado: 'Difícil' } as const
type SaveState = 'idle' | 'saving' | 'saved' | 'error'

function isValidResult(r: unknown): r is AttemptResult {
  if (!r || typeof r !== 'object') return false
  const obj = r as Partial<AttemptResult>
  return typeof obj.accuracy === 'number' && typeof obj.correct_count === 'number' && Array.isArray(obj.questions)
}

export default function QuizRunner() {
  const { quizId = '' } = useParams()
  const { student } = useStudentCtx()
  const nav = useNavigate()
  const { data: quiz, error, loading, reload } = useApi(() => api.quiz(quizId, student.ra), [quizId, student.ra])
  const [answers, setAnswers] = useState<Record<string, AnswerResult>>({})
  const [i, setI] = useState(0)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [result, setResult] = useState<AttemptResult | null>(null)
  const [loadingResult, setLoadingResult] = useState(false)
  const [resultError, setResultError] = useState<string | null>(null)
  const [saveState, setSaveState] = useState<SaveState>('idle')
  const [chatOpen, setChatOpen] = useState(false)
  const [chatConvId, setChatConvId] = useState<string | null>(null)
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const submitLock = useRef(false)
  const initializedQuiz = useRef<string | null>(null)

  useEffect(() => {
    setResult(null)
    setAnswers({})
    setI(0)
    setErr(null)
    setLoadingResult(false)
    setResultError(null)
    setSaveState('idle')
    setChatOpen(false)
    setChatConvId(null)
    setChatMessages([])
    submitLock.current = false
    initializedQuiz.current = null
  }, [quizId])

  const loadSubmittedResult = useCallback(async (targetQuizId: string) => {
    setLoadingResult(true)
    setResultError(null)
    try {
      const res = await api.submit({ ra: student.ra, quiz_id: targetQuizId })
      if (!isValidResult(res)) {
        throw new Error('Os dados do resultado vieram incompletos. Tente novamente.')
      }
      setResult(res)
    } catch (e) {
      setResultError((e as Error).message || 'Não foi possível carregar o resultado do simulado.')
    } finally {
      setLoadingResult(false)
    }
  }, [student.ra])

  useEffect(() => {
    if (!quiz || initializedQuiz.current === quiz.quiz_id) return
    initializedQuiz.current = quiz.quiz_id
    const map = Object.fromEntries((quiz.answers ?? []).map((a) => [a.question_id, a]))
    setAnswers(map)
    const maxIdx = Math.max(0, (quiz.questions?.length ?? 1) - 1)
    if (typeof quiz.current_index === 'number' && quiz.started_at) {
      setI(Math.max(0, Math.min(quiz.current_index, maxIdx)))
    } else {
      const firstOpen = (quiz.questions ?? []).findIndex((q) => !map[q.question_id])
      setI(firstOpen === -1 ? maxIdx : firstOpen)
    }
    setChatConvId(quiz.chat_conversation_id ?? null)
    setChatMessages(Array.isArray(quiz.chat_messages) ? quiz.chat_messages : [])
    if (quiz.attempt_id) {
      loadSubmittedResult(quiz.quiz_id)
    }
  }, [quiz, loadSubmittedResult])

  const persistProgress = useCallback(async (nextIdx: number, nextConvId?: string | null) => {
    if (!quiz || result) return
    setSaveState('saving')
    try {
      await api.saveProgress(quiz.quiz_id, {
        ra: student.ra,
        current_index: nextIdx,
        chat_conversation_id: nextConvId !== undefined ? nextConvId : chatConvId,
      })
      setSaveState('saved')
    } catch {
      setSaveState('error')
    }
  }, [quiz, result, student.ra, chatConvId])

  if (loading && !quiz) return <Loading label="Carregando simulado…" />
  if (error) {
    return (
      <div className="mx-auto max-w-4xl space-y-3">
        <button onClick={() => nav('..', { relative: 'path' })} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <ArrowLeft size={14} /> Simulados
        </button>
        <ErrorState message={error} onRetry={reload} />
      </div>
    )
  }
  if (!quiz) return null

  if (loadingResult) return <Loading label="Processando resultado do simulado…" />
  if (resultError) {
    return (
      <div className="mx-auto max-w-4xl space-y-3">
        <button onClick={() => nav('..', { relative: 'path' })} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <ArrowLeft size={14} /> Voltar aos simulados
        </button>
        <ErrorState message={resultError} onRetry={() => loadSubmittedResult(quiz.quiz_id)} />
      </div>
    )
  }

  if (result) {
    return (
      <Result
        result={result}
        chatOpen={chatOpen}
        setChatOpen={setChatOpen}
        chatConvId={chatConvId}
        chatMessages={chatMessages}
        onChatChange={(cid, msgs) => {
          setChatConvId(cid || null)
          setChatMessages(msgs)
        }}
        onBack={() => nav('..', { relative: 'path' })}
        onReview={(id) => nav(`../${id}`, { relative: 'path' })}
      />
    )
  }

  const questions = quiz.questions ?? []
  const q = questions[i]
  if (!q) {
    return (
      <div className="mx-auto max-w-4xl space-y-3">
        <button onClick={() => nav('..', { relative: 'path' })} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <ArrowLeft size={14} /> Simulados
        </button>
        <EmptyState title="Nenhuma questão disponível neste simulado." hint="Retorne à lista de simulados e tente novamente." />
      </div>
    )
  }

  const a = answers[q.question_id]
  const total = questions.length
  const answeredCount = Object.keys(answers).length

  async function choose(opt: OptionKey) {
    if (a || busy) return
    setBusy(true)
    setErr(null)
    setSaveState('saving')
    try {
      const r = await api.answer(quiz!.quiz_id, { ra: student.ra, question_id: q.question_id, selected_option: opt })
      setAnswers((m) => ({ ...m, [q.question_id]: r }))
      setSaveState('saved')
    } catch (e) {
      setErr((e as Error).message)
      setSaveState('error')
    } finally {
      setBusy(false)
    }
  }

  function goTo(nextIdx: number) {
    const safe = Math.max(0, Math.min(nextIdx, total - 1))
    setI(safe)
    persistProgress(safe)
  }

  async function exitQuiz() {
    await persistProgress(i)
    nav('..', { relative: 'path' })
  }

  async function finish() {
    if (busy || submitLock.current) return
    if (answeredCount < total && !confirm(`Você respondeu ${answeredCount} de ${total}. Questões em branco contam como erro. Finalizar?`)) return
    submitLock.current = true
    setBusy(true)
    setErr(null)
    try {
      const res = await api.submit({ ra: student.ra, quiz_id: quiz!.quiz_id, client_attempt_id: crypto.randomUUID() })
      if (!isValidResult(res)) {
        throw new Error('Os dados do resultado vieram incompletos. Tente novamente.')
      }
      setResult(res)
    } catch (e) {
      setErr((e as Error).message || 'Não foi possível finalizar o simulado.')
    } finally {
      submitLock.current = false
      setBusy(false)
    }
  }

  return (
    <div className={chatOpen ? 'mx-auto max-w-7xl space-y-3' : 'mx-auto max-w-4xl space-y-3'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button onClick={exitQuiz} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <ArrowLeft size={14} /> Simulados
        </button>
        <SaveIndicator state={saveState} onRetry={() => persistProgress(i)} />
      </div>

      {quiz.quiz_type === 'private_review' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#D8C8F5] bg-[#F7F2FF] px-4 py-3 text-xs text-ink/90">
          <Lock size={15} className="mt-0.5 shrink-0 text-rail" />
          <p>
            Esta revisão é exclusiva para você. Seus resultados são privados, não afetam suas notas e não serão compartilhados com o professor.
          </p>
        </div>
      )}

      <div className={chatOpen ? 'grid items-start gap-5 lg:grid-cols-[1fr_360px]' : ''}>
        <Card className="p-6">
          <p className="mb-3 text-xs text-muted">
            {quiz.title}
            {quiz.category === 'ADAPTIVE_REVIEW' && ' • Revisão adaptativa privada'}
            {quiz.category === 'PERSONAL' && ' • Simulado pessoal privado'}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">Questão {i + 1} de {total}</p>
            <Chip>Nível {LEVEL[q.difficulty] ?? q.difficulty} • Múltipla Escolha</Chip>
            <span className="ml-auto"><Chip tone="ai">Tópico: {q.topic_name}</Chip></span>
          </div>
          <div className="my-4 h-1.5 rounded-full bg-surface">
            <div className="h-1.5 rounded-full bg-brand transition-all" style={{ width: `${((i + 1) / total) * 100}%` }} />
          </div>
          <p className="mb-4 font-semibold leading-relaxed">{q.statement}</p>
          <Options q={q} a={a} busy={busy} onChoose={choose} />

          {a && (
            <div className={`mt-4 rounded-xl border-l-4 px-5 py-4 ${a.correct ? 'border-green-600 bg-green-50' : 'border-brand bg-brand-soft'}`}>
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <p className={`text-sm font-semibold ${a.correct ? 'text-green-700' : 'text-brand'}`}>
                  {a.correct ? 'Feedback — Você acertou!' : 'Feedback — Entenda o porquê:'}
                </p>
                <span className="ml-auto flex flex-wrap gap-1.5">
                  {(a.references ?? []).map((r) => <CitationChip key={r.chunk_id} r={r} onClick={() => api.openReference(r, student.ra)} />)}
                </span>
              </div>
              <p className="text-sm text-ink/85">{a.explanation}</p>
            </div>
          )}
          {err && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}

          <div className="mt-5 flex flex-wrap items-center gap-2">
            <Button variant="outline" disabled={i === 0} onClick={() => goTo(i - 1)}>← Questão anterior</Button>
            <Button variant={chatOpen ? 'soft' : 'outline'} onClick={() => setChatOpen((v) => !v)}>
              <MessageCircle size={14} /> {chatOpen ? 'Fechar ChatBot' : 'Tirar dúvida desta questão no ChatBot'}
            </Button>
            <span className="ml-auto" />
            {i < total - 1
              ? <Button onClick={() => goTo(i + 1)}>Próxima Questão →</Button>
              : <Button onClick={finish} disabled={busy}>{busy && <Loader2 size={14} className="animate-spin" />} {busy ? 'Finalizando…' : 'Finalizar simulado'}</Button>}
          </div>
        </Card>

        {chatOpen && (
          <QuizChatPanel
            ra={student.ra}
            disciplineId={quiz.discipline_id}
            quizId={quiz.quiz_id}
            outcomeId={quiz.outcome_id}
            question={q}
            questionNumber={i + 1}
            quizFinished={false}
            conversationId={chatConvId}
            messages={chatMessages}
            onMessagesChange={(cid, msgs) => {
              const validCid = cid || null
              setChatConvId(validCid)
              setChatMessages(msgs)
              if (validCid) persistProgress(i, validCid)
            }}
            onClose={() => setChatOpen(false)}
          />
        )}
      </div>
    </div>
  )
}

function SaveIndicator({ state, onRetry }: { state: SaveState; onRetry: () => void }) {
  if (state === 'idle') return null
  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted">
        <Loader2 size={12} className="animate-spin" /> Salvando progresso...
      </span>
    )
  }
  if (state === 'saved') {
    return (
      <span className="inline-flex items-center gap-1 text-xs text-green-700">
        <CheckCircle2 size={12} /> Progresso salvo.
      </span>
    )
  }
  return (
    <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline">
      Não foi possível salvar. Tentar novamente.
    </button>
  )
}

function Options({ q, a, busy, onChoose }: { q: QuestionPublic; a?: AnswerResult; busy: boolean; onChoose: (k: OptionKey) => void }) {
  return (
    <div className="space-y-2.5">
      {(q.options ?? []).map((o) => {
        const isCorrect = a && o.key === a.correct_option
        const isMineWrong = a && o.key === a.selected_option && !a.correct
        const cls = isCorrect
          ? 'border-green-600 bg-green-50 text-green-800'
          : isMineWrong ? 'border-red-500 bg-red-50 text-red-800'
          : a ? 'border-line text-ink/70' : 'border-line hover:border-brand hover:bg-brand-soft'
        return (
          <button key={o.key} disabled={!!a || busy} onClick={() => onChoose(o.key)}
            className={`flex w-full items-center gap-2 rounded-lg border-2 px-4 py-3 text-left text-sm transition ${cls}`}>
            <span><b>{o.key})</b> {o.text}</span>
            {isCorrect && <span className="ml-auto"><Chip tone="success"><Check size={11} /> Resposta Correta</Chip></span>}
            {isMineWrong && <span className="ml-auto"><Chip tone="danger"><X size={11} /> Sua resposta</Chip></span>}
          </button>
        )
      })}
    </div>
  )
}

function Result({
  result,
  chatOpen,
  setChatOpen,
  chatConvId,
  chatMessages,
  onChatChange,
  onBack,
  onReview,
}: {
  result: AttemptResult
  chatOpen: boolean
  setChatOpen: (v: boolean) => void
  chatConvId: string | null
  chatMessages: ChatMessage[]
  onChatChange: (cid: string, msgs: ChatMessage[]) => void
  onBack: () => void
  onReview: (quizId: string) => void
}) {
  const { student } = useStudentCtx()
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [dismissed, setDismissed] = useState(false)
  const [chatQuestionIdx, setChatQuestionIdx] = useState(0)
  const [autoPrompt, setAutoPrompt] = useState<string | null>(null)

  async function review() {
    if (busy) return
    setBusy(true)
    setErr(null)
    try {
      const next = await api.review(result.quiz_id, student.ra)
      onReview(next.quiz_id)
    } catch (e) {
      setErr((e as Error).message || 'Não foi possível gerar a revisão personalizada agora.')
    } finally {
      setBusy(false)
    }
  }

  const topicResults = Array.isArray(result.topic_results) ? result.topic_results : []
  const topicEvolution = Array.isArray(result.topic_evolution) ? result.topic_evolution : []
  const questions = Array.isArray(result.questions) ? result.questions : []
  const total = result.correct_count + result.incorrect_count
  const weakTopics = topicResults.filter((t) => t.answered > t.correct)
  const attention = topicEvolution.filter((e) => e.needs_attention)
  const improved = topicEvolution.filter((e) => e.delta > 0)
  const chatQuestion = questions[chatQuestionIdx] ?? questions[0]

  return (
    <div className={chatOpen ? 'mx-auto max-w-7xl space-y-4' : 'mx-auto max-w-4xl space-y-4'}>
      <button onClick={onBack} className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft size={14} /> Simulados e Revisões
      </button>

      {result.quiz_type === 'private_review' && (
        <div className="flex items-start gap-2.5 rounded-xl border border-[#D8C8F5] bg-[#F7F2FF] px-4 py-3 text-xs text-ink/90">
          <Lock size={15} className="mt-0.5 shrink-0 text-rail" />
          <p>
            Esta revisão é exclusiva para você. Seus resultados são privados, não afetam suas notas e não serão compartilhados com o professor.
          </p>
        </div>
      )}

      <div className={chatOpen && chatQuestion ? 'grid items-start gap-5 lg:grid-cols-[1fr_360px]' : ''}>
        <div className="space-y-4">
          <Card className="flex flex-wrap items-center gap-6 p-6">
            <div>
              <p className="text-xs uppercase tracking-wide text-muted">Sua pontuação</p>
              <p className={`text-4xl font-bold ${result.accuracy >= 70 ? 'text-green-600' : 'text-amber-600'}`}>{result.accuracy}%</p>
              <p className="text-sm text-muted">{result.correct_count} acertos • {result.incorrect_count} erros de {total}</p>
            </div>
            <div className="min-w-[220px] flex-1 space-y-2">
              {topicResults.map((t) => (
                <div key={t.topic_id}>
                  <div className="flex justify-between text-xs"><span>{t.name}</span><span>{t.correct}/{t.answered}</span></div>
                  <div className="h-1.5 rounded-full bg-surface">
                    <div className="h-1.5 rounded-full bg-green-600" style={{ width: `${t.answered ? (t.correct / t.answered) * 100 : 0}%` }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="flex flex-col items-end gap-1">
              {result.quiz_type === 'private_review' && <Chip tone="ai">Revisão adaptativa privada</Chip>}
            </div>
            {result.duplicate && <p className="w-full text-xs text-muted">Este simulado já havia sido finalizado; mostrando o resultado registrado.</p>}
          </Card>

          {result.incorrect_count > 0 && !dismissed && (
            <Card className="border-[#D8C8F5] bg-[#F7F2FF] p-5">
              <div className="flex items-start gap-3">
                <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-rail text-white">
                  <Sparkles size={18} />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                  <h2 className="font-semibold text-ink">
                    {result.quiz_type === 'private_review' ? 'Vamos continuar reforçando esses pontos?' : 'Vamos reforçar seu aprendizado?'}
                  </h2>
                  <p className="text-sm text-ink/85">
                    {result.quiz_type === 'private_review'
                      ? 'Você ainda encontrou desafios em alguns tópicos desta revisão. Posso gerar uma nova revisão ainda mais direcionada para consolidar esses conceitos.'
                      : 'Identificamos que você apresentou dificuldades em alguns conteúdos deste simulado. Podemos criar uma revisão exclusiva para ajudar você a compreender melhor esses conceitos.'}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {weakTopics.map((t) => (
                      <Chip key={t.topic_id} tone="warning">{t.name} ({t.correct}/{t.answered})</Chip>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button onClick={review} disabled={busy}>
                      {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                      {busy ? 'Gerando revisão personalizada…' : 'Gerar revisão personalizada'}
                    </Button>
                    <Button variant="outline" disabled={busy} onClick={() => setDismissed(true)}>
                      Revisar mais tarde
                    </Button>
                  </div>
                  {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
                </div>
              </div>
            </Card>
          )}

          {result.incorrect_count === 0 && (
            <Card className="border-green-200 bg-green-50 p-4">
              <p className="text-sm font-semibold text-green-800">
                {result.quiz_type === 'private_review'
                  ? 'Excelente evolução! Você dominou os conceitos desta revisão com 100% de aproveitamento.'
                  : 'Parabéns! Você acertou todas as questões deste simulado.'}
              </p>
            </Card>
          )}

          {(improved.length > 0 || (result.quiz_type === 'private_review' && topicEvolution.length > 0)) && (
            <Card className="p-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                <TrendingUp size={16} className="text-brand" /> Evolução nos tópicos revisados
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {topicEvolution.map((ev) => (
                  <div key={ev.topic_id} className="rounded-lg border border-line bg-surface/60 px-3.5 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-ink">{ev.topic_name}</span>
                      <Chip tone={ev.delta > 0 ? 'success' : ev.needs_attention ? 'warning' : 'neutral'}>
                        {ev.delta > 0 ? `+${ev.delta}%` : `${ev.delta}%`}
                      </Chip>
                    </div>
                    <p className="mt-1 text-muted">
                      Inicial: {ev.initial_accuracy}% → Atual: <b className="text-ink">{ev.latest_accuracy}%</b> ({ev.attempts_count} {ev.attempts_count === 1 ? 'tentativa' : 'tentativas'})
                    </p>
                  </div>
                ))}
              </div>
              {attention.length > 0 && (
                <p className="mt-3 text-xs text-muted">
                  Conteúdos que ainda precisam de reforço: <b className="text-ink">{attention.map((a) => a.topic_name).join(', ')}</b>.
                </p>
              )}
            </Card>
          )}

          <div className="space-y-3">
            <h2 className="text-sm font-semibold">Correção educativa e fontes originais</h2>
            {questions.map((q, idx) => (
              <Card key={q.question_id} className="p-5">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <p className="text-sm font-semibold">Questão {idx + 1}</p>
                  <Chip tone="ai">{q.topic_name}</Chip>
                  <span className="ml-auto">{q.correct ? <Chip tone="success">Acertou</Chip> : <Chip tone="danger">{q.selected_option ? 'Precisa de reforço' : 'Em branco'}</Chip>}</span>
                </div>
                <p className="mb-2 text-sm font-medium">{q.statement}</p>
                <p className="text-sm">
                  Sua resposta: <b>{q.selected_option ?? '—'}</b> • Correta: <b>{q.correct_option}) {(q.options ?? []).find((o) => o.key === q.correct_option)?.text ?? ''}</b>
                </p>
                <p className="mt-2 text-sm text-ink/80">{q.explanation}</p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {(q.references ?? []).map((r) => <CitationChip key={r.chunk_id} r={r} onClick={() => api.openReference(r, student.ra)} />)}
                  <button
                    type="button"
                    onClick={() => {
                      setChatQuestionIdx(idx)
                      setChatOpen(true)
                      setAutoPrompt(`Explique a questão ${idx + 1} sobre ${q.topic_name}: por que a alternativa ${q.correct_option} está correta e as demais incorretas?`)
                    }}
                    className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-brand hover:underline"
                  >
                    <MessageCircle size={12} /> Explicar com o Tutor IA
                  </button>
                </div>
              </Card>
            ))}
          </div>
        </div>

        {chatOpen && chatQuestion && (
          <QuizChatPanel
            ra={student.ra}
            disciplineId={result.discipline_id}
            quizId={result.quiz_id}
            outcomeId={null}
            question={chatQuestion}
            questionNumber={chatQuestionIdx + 1}
            quizFinished
            conversationId={chatConvId}
            messages={chatMessages}
            autoPrompt={autoPrompt}
            onAutoPromptConsumed={() => setAutoPrompt(null)}
            onMessagesChange={onChatChange}
            onClose={() => setChatOpen(false)}
          />
        )}
      </div>
    </div>
  )
}
