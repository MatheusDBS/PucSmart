import { useMemo, useState } from 'react'
import {
  Bookmark, Check, CheckCircle2, ExternalLink, Eye, FolderPlus, Loader2, RotateCcw, Search,
  ShieldCheck, Trash2,
} from 'lucide-react'
import { Modal } from './Overlay'
import { Button, Card, Chip, EmptyState, ErrorState, Loading } from './ui'
import { useApi } from '../hooks/useApi'
import { api } from '../services/api'
import type {
  CurationAction,
  CurationPurpose,
  CurationRecommendation,
  CurationStatus,
  LearningOutcome,
} from '../types/api'

const PURPOSE_LABEL: Record<CurationPurpose, string> = {
  atualizacao_conceito: 'Atualização de conceito',
  pesquisa_recente: 'Pesquisa recente',
  material_complementar: 'Material complementar',
  aplicacao_pratica: 'Aplicação prática',
  reforco_pedagogico: 'Reforço pedagógico',
  possivel_desatualizacao: 'Possível conteúdo desatualizado',
}

const STATUS_TABS: { key: 'all' | CurationStatus; label: string }[] = [
  { key: 'all', label: 'Todas' },
  { key: 'new', label: 'Novas recomendações' },
  { key: 'saved', label: 'Salvas para depois' },
  { key: 'approved', label: 'Aprovadas' },
  { key: 'incorporated', label: 'Incorporadas à disciplina' },
  { key: 'discarded', label: 'Descartadas' },
]

export function CurationPanel({
  disciplineId,
  outcomes,
  defaultOutcomeId,
  onMaterialsChanged,
}: {
  disciplineId: string
  outcomes: LearningOutcome[]
  defaultOutcomeId?: string | null
  onMaterialsChanged?: () => void
}) {
  const list = useApi(() => api.curationList(disciplineId), [disciplineId])
  const [query, setQuery] = useState('')
  const [searchOutcome, setSearchOutcome] = useState(defaultOutcomeId ?? '')
  const [searching, setSearching] = useState(false)
  const [searchInfo, setSearchInfo] = useState<{ warnings: string[]; queries: string[] } | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [actionBusyId, setActionBusyId] = useState<string | null>(null)
  const [detail, setDetail] = useState<CurationRecommendation | null>(null)

  // Filtros da biblioteca
  const [statusTab, setStatusTab] = useState<'all' | CurationStatus>('all')
  const [textFilter, setTextFilter] = useState('')
  const [outcomeFilter, setOutcomeFilter] = useState('')
  const [purposeFilter, setPurposeFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [yearFilter, setYearFilter] = useState('')
  const [langFilter, setLangFilter] = useState('')
  const [sourceFilter, setSourceFilter] = useState('')
  const [onlyOa, setOnlyOa] = useState(false)
  const [onlyPeer, setOnlyPeer] = useState(false)
  const [sortBy, setSortBy] = useState<'relevance' | 'date'>('relevance')

  const items = useMemo(() => list.data ?? [], [list.data])

  const facets = useMemo(() => ({
    types: Array.from(new Set(items.map((i) => i.material_type))),
    years: Array.from(new Set(items.map((i) => i.year).filter((y): y is number => y !== null))).sort((a, b) => b - a),
    langs: Array.from(new Set(items.map((i) => i.language))),
    sources: Array.from(new Set(items.map((i) => i.source_name))),
  }), [items])

  const filtered = useMemo(() => {
    const q = textFilter.trim().toLowerCase()
    const res = items.filter((i) => {
      if (statusTab !== 'all' && i.status !== statusTab) return false
      if (statusTab === 'all' && i.status === 'discarded') return false
      if (outcomeFilter && i.outcome_id !== outcomeFilter) return false
      if (purposeFilter && i.purpose !== purposeFilter) return false
      if (typeFilter && i.material_type !== typeFilter) return false
      if (yearFilter && String(i.year ?? '') !== yearFilter) return false
      if (langFilter && i.language !== langFilter) return false
      if (sourceFilter && i.source_name !== sourceFilter) return false
      if (onlyOa && !i.open_access) return false
      if (onlyPeer && !i.peer_reviewed) return false
      if (q) {
        const hay = `${i.title} ${i.authors} ${i.topic} ${i.summary} ${i.doi ?? ''}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
    if (sortBy === 'date') {
      return [...res].sort((a, b) => (b.year ?? 0) - (a.year ?? 0))
    }
    return res
  }, [items, statusTab, textFilter, outcomeFilter, purposeFilter, typeFilter, yearFilter, langFilter, sourceFilter, onlyOa, onlyPeer, sortBy])

  async function runSearch() {
    if (searching) return
    setSearching(true)
    setErr(null)
    setSearchInfo(null)
    try {
      const res = await api.curationSearch(disciplineId, {
        outcome_id: searchOutcome || null,
        query: query.trim() || null,
      })
      setSearchInfo({ warnings: res.warnings, queries: res.searched_queries })
      list.reload()
    } catch (e) {
      setErr((e as Error).message || 'Não foi possível pesquisar fontes externas.')
    } finally {
      setSearching(false)
    }
  }

  async function runAction(rec: CurationRecommendation, action: CurationAction, targetOutcomeId?: string | null) {
    setActionBusyId(rec.recommendation_id)
    setErr(null)
    try {
      const updated = await api.curationAction(disciplineId, rec.recommendation_id, {
        action,
        outcome_id: targetOutcomeId ?? rec.outcome_id ?? outcomes[0]?.outcome_id ?? null,
      })
      list.setData((prev) => (prev ? prev.map((x) => (x.recommendation_id === updated.recommendation_id ? updated : x)) : prev))
      if (detail?.recommendation_id === updated.recommendation_id) setDetail(updated)
      if (action === 'add_to_modules' || action === 'authorize_ai') {
        onMaterialsChanged?.()
      }
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setActionBusyId(null)
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-ai-line bg-ai p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-[220px] flex-1">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tema opcional (ou deixe vazio para buscar pelos PDFs e dificuldades da turma)"
              className="w-full rounded-lg border border-line bg-white px-3 py-2 text-xs outline-none focus:border-brand"
            />
          </div>
          <select
            value={searchOutcome}
            onChange={(e) => setSearchOutcome(e.target.value)}
            className="rounded-lg border border-line bg-white px-3 py-2 text-xs"
          >
            <option value="">Todos os RAs</option>
            {outcomes.map((o) => <option key={o.outcome_id} value={o.outcome_id}>{o.outcome_id} — {o.name}</option>)}
          </select>
          <Button variant="dark" onClick={runSearch} disabled={searching}>
            {searching ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
            {searching ? 'Pesquisando fontes reais…' : 'Buscar novos materiais'}
          </Button>
        </div>
        <p className="mt-2 text-[11px] text-muted">
          Fontes verificadas: OpenAlex e Crossref. Nenhuma pesquisa externa altera automaticamente os materiais ou a IA dos alunos.
        </p>
        {searchInfo && (
          <div className="mt-2 space-y-1 text-xs">
            {searchInfo.queries.length > 0 && (
              <p className="text-muted">Consultas executadas: {searchInfo.queries.join(' • ')}</p>
            )}
            {searchInfo.warnings.map((w, idx) => (
              <p key={idx} className="rounded bg-amber-50 px-2.5 py-1 text-amber-800">{w}</p>
            ))}
          </div>
        )}
        {err && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err}</p>}
      </Card>

      {/* Biblioteca de curadoria: abas de status */}
      <div className="flex flex-wrap gap-1.5">
        {STATUS_TABS.map((t) => {
          const count = t.key === 'all'
            ? items.filter((i) => i.status !== 'discarded').length
            : items.filter((i) => i.status === t.key).length
          const active = statusTab === t.key
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setStatusTab(t.key)}
              className={`rounded-full border px-3 py-1 text-xs transition ${
                active ? 'border-brand bg-brand-soft font-semibold text-brand' : 'border-line bg-white text-muted hover:text-ink'
              }`}
            >
              {t.label} ({count})
            </button>
          )
        })}
      </div>

      {/* Filtros detalhados */}
      <Card className="p-3.5">
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input
            value={textFilter}
            onChange={(e) => setTextFilter(e.target.value)}
            placeholder="Filtrar por título, autor, DOI…"
            className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs outline-none focus:border-brand"
          />
          <select value={outcomeFilter} onChange={(e) => setOutcomeFilter(e.target.value)} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
            <option value="">RA: Todos</option>
            {outcomes.map((o) => <option key={o.outcome_id} value={o.outcome_id}>{o.outcome_id}</option>)}
          </select>
          <select value={purposeFilter} onChange={(e) => setPurposeFilter(e.target.value)} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
            <option value="">Finalidade: Todas</option>
            {Object.entries(PURPOSE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
          <select value={sortBy} onChange={(e) => setSortBy(e.target.value as 'relevance' | 'date')} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
            <option value="relevance">Ordenar: Relevância</option>
            <option value="date">Ordenar: Mais recentes</option>
          </select>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
            <option value="">Tipo: Todos</option>
            {facets.types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
            <option value="">Ano: Todos</option>
            {facets.years.map((y) => <option key={y} value={String(y)}>{y}</option>)}
          </select>
          <select value={langFilter} onChange={(e) => setLangFilter(e.target.value)} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
            <option value="">Idioma: Todos</option>
            {facets.langs.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <select value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-xs">
            <option value="">Fonte: Todas</option>
            {facets.sources.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-4 text-xs text-muted">
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={onlyOa} onChange={(e) => setOnlyOa(e.target.checked)} /> Somente acesso aberto
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input type="checkbox" checked={onlyPeer} onChange={(e) => setOnlyPeer(e.target.checked)} /> Somente revisado por pares
          </label>
        </div>
      </Card>

      {list.loading && !list.data && <Loading label="Carregando biblioteca de curadoria…" />}
      {list.error && <ErrorState message={list.error} onRetry={list.reload} />}

      {list.data && filtered.length === 0 && (
        <EmptyState
          title="Nenhuma recomendação acadêmica neste filtro."
          hint='Clique em "Buscar novos materiais" para pesquisar publicações reais relacionadas à disciplina e às dificuldades da turma.'
        />
      )}

      <div className="space-y-3">
        {filtered.map((rec) => {
          const busy = actionBusyId === rec.recommendation_id
          return (
            <Card key={rec.recommendation_id} className="p-4">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-sm text-ink">{rec.title}</p>
                  <p className="mt-0.5 text-xs text-muted">
                    {rec.authors} • {rec.published_date} • {rec.source_name} • {rec.material_type}
                  </p>
                </div>
                <Chip tone="brand">{PURPOSE_LABEL[rec.purpose] ?? rec.purpose}</Chip>
                {rec.driven_by_difficulty ? (
                  <Chip tone="warning">Dificuldade da turma</Chip>
                ) : (
                  <Chip tone="ai">Atualização acadêmica</Chip>
                )}
              </div>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {rec.outcome_id && <Chip>{rec.outcome_id}</Chip>}
                <Chip>{rec.topic}</Chip>
                <Chip tone={rec.open_access ? 'success' : 'neutral'}>
                  {rec.open_access ? 'Acesso aberto' : 'Acesso restrito'}
                </Chip>
                {rec.peer_reviewed && <Chip tone="success">Revisado por pares</Chip>}
                {rec.abstract_only && <Chip>Apenas resumo analisado</Chip>}
                {rec.ai_authorized && <Chip tone="success">Autorizado na IA dos alunos</Chip>}
              </div>

              <p className="mt-2.5 text-xs text-ink/85">{rec.justification}</p>
              <p className="mt-1 text-xs text-muted">
                <b>Relação com materiais atuais:</b> {rec.relation_to_current_materials}
              </p>
              {rec.divergence_note && (
                <p className="mt-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs text-amber-800">
                  <b>Possível atualização/divergência:</b> {rec.divergence_note}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs">
                <Button variant="outline" className="!py-1 !px-2.5 text-xs" onClick={() => window.open(rec.url, '_blank', 'noopener')}>
                  <ExternalLink size={12} /> Visualizar fonte original
                </Button>
                <Button variant="outline" className="!py-1 !px-2.5 text-xs" onClick={() => setDetail(rec)}>
                  <Eye size={12} /> Analisar material
                </Button>
                {rec.status !== 'saved' && rec.status !== 'incorporated' && (
                  <Button variant="outline" className="!py-1 !px-2.5 text-xs" disabled={busy} onClick={() => runAction(rec, 'save')}>
                    <Bookmark size={12} /> Salvar para depois
                  </Button>
                )}
                {rec.status !== 'approved' && rec.status !== 'incorporated' && (
                  <Button variant="outline" className="!py-1 !px-2.5 text-xs" disabled={busy} onClick={() => runAction(rec, 'approve')}>
                    <Check size={12} /> Aprovar material
                  </Button>
                )}
                {rec.status !== 'incorporated' && (
                  <Button variant="soft" className="!py-1 !px-2.5 text-xs" disabled={busy} onClick={() => runAction(rec, 'add_to_modules')}>
                    <FolderPlus size={12} /> Adicionar aos Módulos
                  </Button>
                )}
                {!rec.ai_authorized && (
                  <Button className="!py-1 !px-2.5 text-xs" disabled={busy} onClick={() => runAction(rec, 'authorize_ai')}>
                    <ShieldCheck size={12} /> Autorizar para a IA dos alunos
                  </Button>
                )}
                {rec.status !== 'discarded' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(rec, 'discard')}
                    className="ml-auto inline-flex items-center gap-1 text-xs text-muted hover:text-red-700"
                  >
                    <Trash2 size={12} /> Descartar
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => runAction(rec, 'restore')}
                    className="ml-auto inline-flex items-center gap-1 text-xs text-brand hover:underline"
                  >
                    <RotateCcw size={12} /> Restaurar
                  </button>
                )}
              </div>
              {rec.approved_at && (
                <p className="mt-2 flex items-center gap-1 text-[11px] text-green-700">
                  <CheckCircle2 size={11} /> Aprovado em {new Date(rec.approved_at).toLocaleString('pt-BR')}
                  {rec.outcome_id && ` • RA: ${rec.outcome_id}`}
                </p>
              )}
            </Card>
          )
        })}
      </div>

      {detail && (
        <Modal
          title={detail.title}
          onClose={() => setDetail(null)}
          footer={(
            <>
              <Button variant="outline" onClick={() => window.open(detail.url, '_blank', 'noopener')}>
                <ExternalLink size={14} /> Abrir publicação oficial
              </Button>
              <Button onClick={() => setDetail(null)}>Fechar</Button>
            </>
          )}
        >
          <div className="space-y-3 text-xs leading-relaxed">
            <p className="text-muted">
              <b>Autores / Instituição:</b> {detail.authors} • <b>Data:</b> {detail.published_date} • <b>Fonte:</b> {detail.source_name}
              {detail.doi && <> • <b>DOI:</b> {detail.doi}</>}
            </p>
            <div>
              <p className="font-semibold text-ink">Resumo disponível</p>
              <p className="text-ink/85">{detail.summary}</p>
              {detail.abstract_only && (
                <p className="mt-1 text-[11px] text-amber-700">
                  Nota: apenas o resumo/metadados desta publicação estavam disponíveis para análise automática.
                </p>
              )}
            </div>
            <div>
              <p className="font-semibold text-ink">Justificativa pedagógica</p>
              <p className="text-ink/85">{detail.justification}</p>
            </div>
            <div>
              <p className="font-semibold text-ink">Possível aplicação em sala de aula</p>
              <p className="text-ink/85">{detail.classroom_application}</p>
            </div>
            <div>
              <p className="font-semibold text-ink">Relação com os materiais atuais</p>
              <p className="text-ink/85">{detail.relation_to_current_materials}</p>
            </div>
            {detail.divergence_note && (
              <div className="rounded-lg bg-amber-50 p-2.5 text-amber-800">
                <p className="font-semibold">Possível atualização / divergência</p>
                <p>{detail.divergence_note}</p>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  )
}
