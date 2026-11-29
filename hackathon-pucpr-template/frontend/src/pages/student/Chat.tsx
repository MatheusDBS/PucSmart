// Aluno · ChatBot (Figma): Tutor IA restrito aos PDFs, chips de citação, painel "Fonte Verificada",
// recusa anti-alucinação e histórico de conversas (anotação do Figma).
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ExternalLink, FileText, History, Lightbulb, Loader2, Plus, ShieldAlert, Sparkles } from 'lucide-react'
import { Button, Card, CitationChip } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { ChatMessage, Reference } from '../../types/api'
import { useStudentCtx } from './StudentLayout'

export default function Chat() {
  const { student, discipline } = useStudentCtx()
  const did = discipline.discipline_id
  const [params, setParams] = useSearchParams()
  const history = useApi(() => api.chats(student.ra, did), [student.ra, did])
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [input, setInput] = useState(params.get('q') ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [selected, setSelected] = useState<Reference | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages, busy])
  useEffect(() => { if (params.get('q')) setParams({}, { replace: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const suggestions = [
    ...(discipline.assessment_topics.length ? [`Me dê um resumo de ${discipline.assessment_topics[0]}`] : []),
    'Quais conceitos principais aparecem nos materiais?',
    'Em qual material e página está a definição de um conceito?',
  ]

  async function send(text: string) {
    const question = text.trim()
    if (!question || busy) return
    setBusy(true)
    setErr(null)
    setInput('')
    const now = new Date().toISOString()
    setMessages((m) => [...m, { role: 'user', text: question, references: [], refusal: false, at: now }])
    try {
      const r = await api.chat({ ra: student.ra, discipline_id: did, question, conversation_id: conversationId })
      setConversationId(r.conversation_id)
      setMessages((m) => [...m, { role: 'assistant', text: r.answer, references: r.references, refusal: r.refusal, at: now }])
      if (r.references[0]) setSelected(r.references[0])
      history.reload()
    } catch (e) {
      setErr((e as Error).message)
      setMessages((m) => m.slice(0, -1))
      setInput(question)
    } finally {
      setBusy(false)
    }
  }

  function openConversation(id: string) {
    const c = history.data?.find((x) => x.conversation_id === id)
    if (!c) return
    setConversationId(c.conversation_id)
    setMessages(c.messages)
    setSelected(c.messages.flatMap((m) => m.references)[0] ?? null)
    setShowHistory(false)
  }

  function newConversation() {
    setConversationId(null)
    setMessages([])
    setSelected(null)
    setShowHistory(false)
  }

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1fr_380px]">
      <Card className="flex h-[calc(100vh-190px)] min-h-[440px] flex-col">
        <div className="relative flex flex-wrap items-center gap-2 border-b border-line px-5 py-3">
          <p className="font-semibold">Tutor IA — {discipline.name}</p>
          <div className="ml-auto flex gap-2">
            <Button variant="outline" className="!py-1.5" onClick={() => setShowHistory((v) => !v)}>
              <History size={14} /> Histórico
            </Button>
            <Button variant="outline" className="!py-1.5" onClick={newConversation}><Plus size={14} /> Nova conversa</Button>
          </div>
          {showHistory && (
            <div className="absolute right-4 top-12 z-10 max-h-80 w-80 overflow-y-auto rounded-xl border border-line bg-white p-2 shadow-lg">
              {!history.data?.length && <p className="p-3 text-sm text-muted">Nenhuma conversa ainda.</p>}
              {history.data?.map((c) => (
                <button key={c.conversation_id} onClick={() => openConversation(c.conversation_id)}
                  className={`block w-full rounded-lg px-3 py-2 text-left hover:bg-surface ${c.conversation_id === conversationId ? 'bg-brand-soft' : ''}`}>
                  <p className="truncate text-sm font-medium">{c.title}</p>
                  <p className="text-[11px] text-muted">{c.updated_at && new Date(c.updated_at).toLocaleString('pt-BR')} • {c.messages.length / 2} perguntas</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 && (
            <div className="py-10 text-center text-sm text-muted">
              <Sparkles className="mx-auto mb-2 text-brand" size={22} />
              Pergunte sobre os PDFs oficiais de {discipline.name}. As respostas usam somente os materiais do professor e trazem a fonte.
            </div>
          )}
          {messages.map((m, i) => m.role === 'user' ? (
            <div key={i} className="flex justify-end">
              <p className="max-w-[80%] rounded-xl bg-rail-dark px-4 py-2.5 text-sm text-white">{m.text}</p>
            </div>
          ) : m.refusal ? (
            <div key={i} className="max-w-[85%] rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
              <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-amber-800">
                <ShieldAlert size={15} /> Trava Anti-Alucinação (Fora de Escopo)
              </p>
              <p className="text-sm text-amber-900">{m.text}</p>
            </div>
          ) : (
            <div key={i} className="max-w-[85%] rounded-xl border border-line px-4 py-3">
              <p className="mb-1 flex items-center gap-1.5 text-sm font-semibold text-brand"><Sparkles size={14} /> PUC Smart Tutor</p>
              <p className="whitespace-pre-line text-sm leading-relaxed">{m.text}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {m.references.map((r) => (
                  <CitationChip key={r.chunk_id} r={r} active={selected?.chunk_id === r.chunk_id} onClick={() => setSelected(r)} />
                ))}
              </div>
            </div>
          ))}
          {busy && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={14} className="animate-spin" /> Consultando os materiais…</p>}
          <div ref={end} />
        </div>

        <div className="border-t border-line px-5 py-4">
          <div className="mb-3 flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <button key={s} onClick={() => send(s)} disabled={busy}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-3 py-1 text-xs hover:border-brand">
                <Lightbulb size={12} className="text-amber-500" /> {s}
              </button>
            ))}
          </div>
          {err && <p className="mb-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
          <form onSubmit={(e: FormEvent) => { e.preventDefault(); send(input) }} className="flex gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value)} maxLength={2000}
              placeholder={`Pergunte algo sobre os PDFs oficiais de ${discipline.name}…`}
              className="flex-1 rounded-lg border border-line px-3 py-2.5 text-sm outline-none focus:border-brand" />
            <Button type="submit" disabled={busy || !input.trim()}>Enviar ↵</Button>
          </form>
        </div>
      </Card>

      <SourcePanel r={selected} ra={student.ra} />
    </div>
  )
}

function SourcePanel({ r, ra }: { r: Reference | null; ra: string }) {
  return (
    <Card className="flex flex-col p-5">
      <div className="mb-3 flex items-center gap-2 border-b border-line pb-3">
        <FileText size={16} className="text-muted" />
        <p className="font-semibold text-rail">Fonte Verificada</p>
        {r && <span className="ml-auto rounded-full border border-ai-line bg-ai px-2.5 py-0.5 text-xs font-medium text-rail">Página {r.page}</span>}
      </div>
      {r ? (
        <>
          <p className="mb-3 text-sm font-semibold">{r.filename}</p>
          <div className="flex-1 rounded-lg border border-line bg-surface p-4">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-muted">Trecho original do documento</p>
            <p className="text-sm leading-relaxed"><mark className="bg-yellow-200/80 px-0.5">"{r.excerpt}"</mark></p>
          </div>
          <Button variant="outline" className="mt-3" onClick={() => api.openReference(r, ra)}>
            <ExternalLink size={14} /> Abrir PDF na página {r.page}
          </Button>
        </>
      ) : (
        <p className="flex-1 text-sm text-muted">Clique em um chip de citação da conversa para ver o trecho exato do PDF.</p>
      )}
      <p className="mt-4 rounded-lg bg-ai px-3 py-2 text-xs text-rail">
        <b>✓ Verificabilidade:</b> cada citação é conferida pelo servidor contra os PDFs oficiais da disciplina.
      </p>
    </Card>
  )
}
