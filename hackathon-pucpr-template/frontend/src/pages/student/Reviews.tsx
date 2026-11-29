// Aluno · Revisões (Figma): escopo RA específico ou PDF específico, seções com citações, histórico por RA,
// "Tirar dúvida deste conteúdo no ChatBot" e "Praticar no Simulado (RA)". Sem a seção "Resumo rápido" (anotação).
import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Clock, Loader2, MessageCircle, Sparkles } from 'lucide-react'
import { Button, Card, Chip, CitationChip, EmptyState, ErrorState, Loading } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { SummaryResponse } from '../../types/api'
import { useStudentCtx } from './StudentLayout'

export default function Reviews() {
  const { student, discipline } = useStudentCtx()
  const did = discipline.discipline_id
  const nav = useNavigate()
  const [params, setParams] = useSearchParams()
  const mats = useApi(() => api.materials(did, { ra: student.ra }), [did, student.ra])
  const initial = params.get('material') ? `pdf:${params.get('material')}` : `ra:${discipline.outcomes[0]?.outcome_id ?? ''}`
  const [scope, setScope] = useState(initial)
  const outcomeFilter = scope.startsWith('ra:') ? scope.slice(3) : undefined
  const hist = useApi(() => api.summaries(student.ra, did, outcomeFilter), [student.ra, did, outcomeFilter])
  const [current, setCurrent] = useState<SummaryResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [opening, setOpening] = useState(false)

  useEffect(() => { if (params.get('material')) setParams({}, { replace: true }) }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const ready = (mats.data ?? []).filter((m) => m.processing_status === 'ready')

  async function generate() {
    setBusy(true)
    setErr(null)
    try {
      const [kind, id] = scope.split(':')
      setCurrent(await api.summary({ ra: student.ra, discipline_id: did, ...(kind === 'ra' ? { outcome_id: id } : { material_ids: [id] }) }))
      hist.reload()
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function open(id: string) {
    setOpening(true)
    setErr(null)
    try { setCurrent(await api.summaryById(id, student.ra)) } catch (e) { setErr((e as Error).message) } finally { setOpening(false) }
  }

  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-3 px-5 py-3">
        <span className="text-sm font-medium text-muted">Escopo da revisão:</span>
        <select value={scope} onChange={(e) => setScope(e.target.value)} disabled={busy}
          className="min-w-[260px] rounded-lg border border-line bg-white px-3 py-2 text-sm">
          <optgroup label="RA específico">
            {discipline.outcomes.map((o) => <option key={o.outcome_id} value={`ra:${o.outcome_id}`}>{o.outcome_id} — {o.name}</option>)}
          </optgroup>
          {ready.length > 0 && (
            <optgroup label="PDF específico">
              {ready.map((m) => <option key={m.material_id} value={`pdf:${m.material_id}`}>{m.filename}</option>)}
            </optgroup>
          )}
        </select>
        <Button className="ml-auto" onClick={generate} disabled={busy || !scope.split(':')[1]}>
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
          {busy ? 'Lendo todos os materiais do escopo…' : 'Gerar Revisão Guiada'}
        </Button>
        {err && <p className="w-full rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
      </Card>

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_320px]">
        <Card className="p-6">
          {opening && <Loading />}
          {!current && !opening && (
            <EmptyState title="Escolha um RA ou um PDF e gere sua revisão guiada."
              hint="O resumo cobre todo o conteúdo do escopo, com a página de origem de cada ponto." />
          )}
          {current && !opening && (
            <>
              <div className="mb-4 flex flex-wrap items-start gap-2 border-b border-line pb-3">
                <div className="flex-1">
                  <h2 className="text-lg font-semibold">{current.title}</h2>
                  <p className="text-xs text-muted">Escopo: {current.scope_label} • formato definido pelo professor</p>
                </div>
                {current.cached && <Chip tone="success">Reaproveitado (materiais sem alteração)</Chip>}
              </div>
              <div className="space-y-6">
                {current.sections.map((s, i) => (
                  <section key={i}>
                    <h3 className="mb-2 text-sm font-bold uppercase tracking-wide text-brand">{i + 1}. {s.heading}</h3>
                    <ul className="space-y-3">
                      {s.items.map((it, j) => (
                        <li key={j} className="flex gap-2 text-sm leading-relaxed">
                          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink" />
                          <span>
                            {it.text}{' '}
                            <span className="inline-flex flex-wrap gap-1 align-middle">
                              {it.references.map((r) => <CitationChip key={r.chunk_id} r={r} onClick={() => api.openReference(r, student.ra)} />)}
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <button onClick={() => nav(`../chatbot?q=${encodeURIComponent(`Explique melhor: ${s.heading} (${current.scope_label})`)}`)}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-ink/80 hover:border-brand">
                      <MessageCircle size={12} /> Tirar dúvida deste conteúdo no ChatBot
                    </button>
                  </section>
                ))}
              </div>
            </>
          )}
        </Card>

        <Card className="flex flex-col p-5">
          <p className="mb-3 flex items-center gap-2 font-semibold"><Clock size={16} className="text-muted" /> Histórico de Revisões</p>
          {hist.loading && !hist.data && <Loading />}
          {hist.error && <ErrorState message={hist.error} onRetry={hist.reload} />}
          {hist.data?.length === 0 && <p className="text-sm text-muted">Nenhuma revisão {outcomeFilter ? `do ${outcomeFilter}` : ''} ainda.</p>}
          <div className="space-y-2">
            {hist.data?.map((h) => (
              <button key={h.summary_id} onClick={() => open(h.summary_id)}
                className={`block w-full rounded-lg border px-3 py-2 text-left ${current?.summary_id === h.summary_id ? 'border-brand bg-brand-soft' : 'border-line hover:bg-surface'}`}>
                <p className="truncate text-sm font-medium">{h.scope_label}</p>
                <p className="text-[11px] text-muted">{new Date(h.created_at).toLocaleString('pt-BR')} • {h.cited_documents} PDF(s) citado(s)</p>
              </button>
            ))}
          </div>
          {outcomeFilter && (
            <Button variant="outline" className="mt-auto pt-2" onClick={() => nav(`../simulados?scope=ra:${outcomeFilter}`)}>
              Praticar no Simulado ({outcomeFilter}) →
            </Button>
          )}
        </Card>
      </div>
    </div>
  )
}
