import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2, Send, ShieldAlert, Sparkles, X } from 'lucide-react'
import { Button, Card, Chip, CitationChip } from './ui'
import { api } from '../services/api'
import type { ChatMessage, QuestionPublic } from '../types/api'

export function QuizChatPanel({
  ra,
  disciplineId,
  quizId,
  outcomeId,
  question,
  questionNumber,
  quizFinished,
  conversationId,
  messages,
  autoPrompt,
  onAutoPromptConsumed,
  onMessagesChange,
  onClose,
}: {
  ra: string
  disciplineId: string
  quizId: string
  outcomeId: string | null
  question: QuestionPublic
  questionNumber: number
  quizFinished: boolean
  conversationId: string | null
  messages: ChatMessage[]
  autoPrompt?: string | null
  onAutoPromptConsumed?: () => void
  onMessagesChange: (nextConversationId: string, nextMessages: ChatMessage[]) => void
  onClose: () => void
}) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    panelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [questionNumber])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, busy])

  const suggestions = quizFinished
    ? [
        `Por que a alternativa correta está certa na questão ${questionNumber}?`,
        `Resuma o conceito de ${question.topic_name}.`,
      ]
    : [
        `Explique o conceito de ${question.topic_name} sem dar a resposta.`,
        'Dê um exemplo prático para ajudar a raciocinar.',
      ]

  async function send(text: string) {
    const q = text.trim()
    if (!q || busy) return
    setBusy(true)
    setErr(null)
    setInput('')
    const now = new Date().toISOString()
    const withUser: ChatMessage[] = [...messages, { role: 'user', text: q, references: [], refusal: false, at: now }]
    onMessagesChange(conversationId ?? '', withUser)

    try {
      const r = await api.chat({
        ra,
        discipline_id: disciplineId,
        question: q,
        conversation_id: conversationId,
        outcome_id: outcomeId,
        quiz_context: {
          quiz_id: quizId,
          outcome_id: outcomeId,
          topic_name: question.topic_name,
          statement: question.statement,
          options: (question.options ?? []).map((o) => ({ key: o.key, text: o.text })),
          quiz_finished: quizFinished,
        },
      })
      const nextMsgs: ChatMessage[] = [
        ...withUser,
        { role: 'assistant', text: r.answer, references: r.references ?? [], refusal: r.refusal, at: new Date().toISOString() },
      ]
      onMessagesChange(r.conversation_id, nextMsgs)
    } catch (e) {
      setErr((e as Error).message || 'Não foi possível consultar o Tutor IA.')
      onMessagesChange(conversationId ?? '', messages)
      setInput(q)
    } finally {
      setBusy(false)
    }
  }

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    send(input)
  }

  useEffect(() => {
    if (autoPrompt && !busy) {
      const p = autoPrompt
      onAutoPromptConsumed?.()
      send(p)
    }
  }, [autoPrompt]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={panelRef} className="lg:sticky lg:top-4">
    <Card className="flex h-[560px] flex-col">
      <div className="flex items-start gap-2 border-b border-line px-4 py-3">
        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
          <Sparkles size={16} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Tutor IA — Simulado</p>
          <p className="truncate text-[11px] text-muted">
            Questão {questionNumber} • {question.topic_name}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar painel do ChatBot"
          className="rounded-lg p-1.5 text-muted hover:bg-surface hover:text-ink"
        >
          <X size={16} />
        </button>
      </div>

      <div className="border-b border-line bg-surface/60 px-4 py-2 text-[11px] text-muted">
        {quizFinished
          ? 'Simulado concluído: o tutor pode explicar diretamente as alternativas.'
          : 'Modo tutor: explicações baseadas nos materiais da disciplina, sem entregar a resposta.'}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.length === 0 && (
          <div className="space-y-2 pt-2">
            <p className="text-xs text-muted">Tire suas dúvidas sobre a questão atual usando os materiais da disciplina:</p>
            <div className="flex flex-col gap-1.5">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => send(s)}
                  className="rounded-lg border border-line bg-white px-3 py-2 text-left text-xs text-ink/85 hover:border-brand hover:bg-brand-soft"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m, idx) => (
          <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
                m.role === 'user'
                  ? 'bg-rail text-white'
                  : m.refusal
                    ? 'border border-amber-200 bg-amber-50 text-amber-900'
                    : 'border border-line bg-surface text-ink'
              }`}
            >
              {m.refusal && (
                <p className="mb-1 flex items-center gap-1 font-semibold">
                  <ShieldAlert size={12} /> Sem evidência nos materiais
                </p>
              )}
              <p className="whitespace-pre-wrap">{m.text}</p>
            </div>
            {m.references && m.references.length > 0 && (
              <div className="mt-1.5 flex flex-wrap gap-1">
                {m.references.map((r) => (
                  <CitationChip key={r.chunk_id} r={r} onClick={() => api.openReference(r, ra)} />
                ))}
              </div>
            )}
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-xs text-muted">
            <Loader2 size={14} className="animate-spin text-brand" /> Consultando materiais…
          </div>
        )}
        <div ref={endRef} />
      </div>

      {err && (
        <div className="mx-3 mb-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
          {err}
        </div>
      )}

      <form onSubmit={onSubmit} className="flex items-center gap-2 border-t border-line p-3">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={busy}
          placeholder="Pergunte sobre esta questão…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-xs outline-none focus:border-brand"
        />
        <Button type="submit" disabled={busy || !input.trim()} className="!px-3 !py-2">
          <Send size={14} />
        </Button>
      </form>
      <div className="px-3 pb-2 text-right">
        <Chip tone="ai">Base fechada da disciplina</Chip>
      </div>
    </Card>
    </div>
  )
}
