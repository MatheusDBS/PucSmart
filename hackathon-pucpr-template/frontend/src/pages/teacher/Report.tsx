// Professor · Relatório (Figma): filtro de RA e simulado para a página toda, KPIs, curva de erro, desempenho por aluno.
// Indicadores calculados no backend só com simulados regulares; atualização por polling (15 s).
import { useEffect, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Loader2, RefreshCw, Sparkles } from 'lucide-react'
import { CurationPanel } from '../../components/CurationPanel'
import { Button, Card, Chip, CitationChip, EmptyState, ErrorState, Loading } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { Analytics, InsightResponse } from '../../types/api'
import { useTeacherCtx } from './TeacherLayout'

const SEV_COLOR = { critical: '#dc2626', attention: '#d97706', ok: '#16a34a' }
const sev = (r: number) => (r > 50 ? 'critical' : r >= 25 ? 'attention' : 'ok') as keyof typeof SEV_COLOR

export default function TeacherReport() {
  const { discipline, reloadDiscipline } = useTeacherCtx()
  const did = discipline.discipline_id
  const [params, setParams] = useSearchParams()
  const outcomeId = params.get('ra') ?? ''
  const quizId = params.get('quiz') ?? ''
  const quizzes = useApi(() => api.quizzes(did, { outcome_id: outcomeId || undefined }), [did, outcomeId])
  const { data, error, loading, reload } = useApi(
    () => api.analytics(did, { outcome_id: outcomeId || undefined, quiz_id: quizId || undefined }), [did, outcomeId, quizId])
  const [view, setView] = useState<'topics' | 'questions'>('topics')
  const [insightMode, setInsightMode] = useState<'pedagogical' | 'curation'>('pedagogical')

  useEffect(() => {
    const t = setInterval(reload, 15000)
    return () => clearInterval(t)
  }, [reload])

  const setFilter = (k: 'ra' | 'quiz', v: string) => {
    const next = new URLSearchParams(params)
    if (v) next.set(k, v); else next.delete(k)
    if (k === 'ra') next.delete('quiz')
    setParams(next)
  }

  return (
    <div className="space-y-5">
      <Card className="flex flex-wrap items-center gap-3 px-5 py-3">
        <span className="text-sm font-medium text-muted">Filtrar relatório:</span>
        <select value={outcomeId} onChange={(e) => setFilter('ra', e.target.value)} className="rounded-lg border border-line bg-white px-3 py-2 text-sm">
          <option value="">Todos os RAs</option>
          {discipline.outcomes.map((o) => <option key={o.outcome_id} value={o.outcome_id}>{o.outcome_id} — {o.name}</option>)}
        </select>
        <select value={quizId} onChange={(e) => setFilter('quiz', e.target.value)} className="max-w-[320px] rounded-lg border border-line bg-white px-3 py-2 text-sm">
          <option value="">Todos os simulados</option>
          {quizzes.data?.map((q) => <option key={q.quiz_id} value={q.quiz_id}>{q.title}</option>)}
        </select>
        <div className="flex rounded-full border border-line bg-surface p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setInsightMode('pedagogical')}
            className={`rounded-full px-3 py-1 font-medium transition ${insightMode === 'pedagogical' ? 'bg-rail-dark text-white' : 'text-muted hover:text-ink'}`}
          >
            Insights Pedagógicos
          </button>
          <button
            type="button"
            onClick={() => setInsightMode('curation')}
            className={`rounded-full px-3 py-1 font-medium transition ${insightMode === 'curation' ? 'bg-rail-dark text-white' : 'text-muted hover:text-ink'}`}
          >
            Curadoria Acadêmica
          </button>
        </div>
        <button onClick={reload} className="ml-auto inline-flex items-center gap-1 text-xs text-muted hover:text-ink">
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          {data ? `Atualizado ${new Date(data.updated_at).toLocaleTimeString('pt-BR')}` : 'Atualizar'}
        </button>
      </Card>

      {insightMode === 'curation' ? (
        <CurationPanel
          disciplineId={did}
          outcomes={discipline.outcomes}
          defaultOutcomeId={outcomeId || null}
          onMaterialsChanged={reloadDiscipline}
        />
      ) : (
        <>
          {loading && !data && <Loading label="Calculando indicadores…" />}
          {error && <ErrorState message={error} onRetry={reload} />}
          {data && <Body data={data} view={view} setView={setView} onOpenCuration={() => setInsightMode('curation')} />}
        </>
      )}
    </div>
  )
}

function Kpi({ label, value, sub, tone }: { label: string; value: ReactNode; sub: string; tone?: 'danger' }) {
  return (
    <Card className={`p-4 ${tone === 'danger' ? '!border-red-200 bg-red-50' : ''}`}>
      <p className={`text-[11px] uppercase tracking-wide ${tone === 'danger' ? 'text-red-700' : 'text-muted'}`}>{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone === 'danger' ? 'text-red-700' : ''}`}>{value}</p>
      <p className={`text-xs ${tone === 'danger' ? 'text-red-700' : 'text-muted'}`}>{sub}</p>
    </Card>
  )
}

function Body({ data, view, setView, onOpenCuration }: { data: Analytics; view: 'topics' | 'questions'; setView: (v: 'topics' | 'questions') => void; onOpenCuration: () => void }) {
  if (data.answers === 0) {
    return <EmptyState title="Ainda não há respostas de simulados regulares neste filtro."
      hint="Os indicadores aparecem automaticamente quando os alunos finalizarem simulados. Revisões privadas não entram aqui." />
  }
  const rows = view === 'topics'
    ? data.topics.map((t) => ({ name: t.name, error: t.error_rate, n: t.answered, low: t.low_sample }))
    : data.questions.map((q) => ({ name: q.label, error: q.error_rate, n: q.answered, low: q.answered < 10 }))
  const anyLow = rows.some((r) => r.low)
  const c = data.critical_topic

  return (
    <>
      {data.has_demo_data && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Inclui dados demonstrativos.</p>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Simulados realizados" value={data.completed_quizzes} sub={`${data.answers} respostas registradas`} />
        <Kpi label="Média geral da turma" value={<span className={data.accuracy >= 70 ? 'text-green-600' : 'text-amber-600'}>{data.accuracy}%</span>}
          sub={`Taxa de erro geral: ${data.error_rate}%`} />
        <Kpi label="Tópico mais crítico" tone="danger" value={c ? c.name : '—'}
          sub={c ? `${c.error_rate}% das respostas erradas (${c.answered} resp.)` : 'Sem erros registrados'} />
        <Kpi label="Alunos engajados" value={<>{data.participants} <span className="text-base font-normal text-muted">/ {data.enrolled}</span></>}
          sub={`${data.enrolled ? Math.round((100 * data.participants) / data.enrolled) : 0}% da turma praticou`} />
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[1fr_360px]">
        <Card className="p-5">
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h2 className="font-semibold">Curva de Erro por {view === 'topics' ? 'Tópico' : 'Questão'}</h2>
            <div className="ml-auto flex overflow-hidden rounded-lg border border-line text-xs">
              {(['topics', 'questions'] as const).map((v) => (
                <button key={v} onClick={() => setView(v)} className={`px-3 py-1 ${view === v ? 'bg-rail-dark text-white' : 'bg-white'}`}>
                  {v === 'topics' ? 'Tópicos' : 'Questões'}
                </button>
              ))}
            </div>
          </div>
          <p className="mb-3 text-xs text-muted">
            % de respostas incorretas (não % de alunos), da maior para a menor dificuldade •
            <span className="ml-1 text-red-600">● &gt;50%</span> <span className="text-amber-600">● 25–50%</span> <span className="text-green-600">● &lt;25%</span>
          </p>
          <ResponsiveContainer width="100%" height={Math.max(160, rows.length * 44)}>
            <BarChart data={rows} layout="vertical" margin={{ left: 8, right: 24 }}>
              <CartesianGrid horizontal={false} stroke="#eef0f3" />
              <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={200} tick={{ fontSize: 11 }} />
              <Tooltip formatter={(v, _n, p) => [`${v}% erro • ${(p.payload as { n: number }).n} respostas`, '']} />
              <Bar dataKey="error" radius={[0, 4, 4, 0]} barSize={16}>
                {rows.map((r) => <Cell key={r.name} fill={SEV_COLOR[sev(r.error)]} fillOpacity={r.low ? 0.55 : 1} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          {anyLow && <p className="mt-2 text-xs text-muted">Barras claras: menos de 10 respostas — amostra insuficiente para conclusões confiáveis.</p>}
        </Card>

        <InsightsCard key={JSON.stringify(data.filters)} did={data.discipline_id} filters={data.filters} onOpenCuration={onOpenCuration} />
      </div>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold">Desempenho por Aluno</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-surface text-left text-[11px] uppercase tracking-wide text-muted">
              <tr><th className="px-3 py-2">Nome do aluno</th><th className="px-3 py-2">Simulados feitos</th>
                <th className="px-3 py-2">Aproveitamento</th><th className="px-3 py-2">Principal dificuldade</th></tr>
            </thead>
            <tbody>
              {data.students.map((s) => (
                <tr key={s.ra} className="border-t border-line">
                  <td className="px-3 py-3">{s.name}</td>
                  <td className="px-3 py-3">{s.completed_quizzes}</td>
                  <td className="px-3 py-3"><Chip tone={s.accuracy >= 70 ? 'success' : s.accuracy >= 50 ? 'warning' : 'danger'}>{s.accuracy}%</Chip></td>
                  <td className="px-3 py-3">{s.main_difficulty ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  )
}

function InsightsCard({ did, filters, onOpenCuration }: { did: string; filters: Analytics['filters']; onOpenCuration: () => void }) {
  const [data, setData] = useState<InsightResponse | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  async function run() {
    setBusy(true)
    setErr(null)
    try {
      setData(await api.insight(did, { outcome_id: filters.outcome_id ?? undefined, quiz_id: filters.quiz_id ?? undefined }))
    } catch (e) {
      setErr((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card className="flex max-h-[440px] flex-col border-ai-line bg-ai p-5">
      <div className="mb-3 flex shrink-0 items-center gap-2">
        <Sparkles size={16} className="text-brand" />
        <h2 className="font-semibold">Insights da IA</h2>
        <span className="ml-auto"><Chip tone="ai">Análise sobre os indicadores</Chip></span>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        {!data && !busy && (
          <p className="text-sm text-ink/80">A IA interpreta os indicadores calculados pelo sistema (sem dados pessoais) e sugere revisões com base nos materiais da disciplina.</p>
        )}
        {busy && <p className="flex items-center gap-2 text-sm text-muted"><Loader2 size={14} className="animate-spin" /> Analisando indicadores…</p>}
        {err && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        {data?.sample_warning && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{data.sample_warning}</p>}
        {data?.insights.map((i, k) => (
          <div key={k} className="rounded-lg border border-ai-line bg-white px-4 py-3">
            <p className="text-sm font-semibold text-rail">{i.title}</p>
            <p className="text-sm text-ink/85">{i.text}</p>
            {i.material_refs.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">{i.material_refs.map((r) => <CitationChip key={r.chunk_id} r={r} onClick={() => api.openReference(r)} />)}</div>
            )}
          </div>
        ))}
      </div>
      <div className="shrink-0 pt-3">
        {data && <p className="mb-2 text-[11px] text-muted">Recomendações pedagógicas, não diagnóstico. Base: {data.based_on.answers} respostas de {data.based_on.participants} aluno(s).</p>}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="dark" onClick={run} disabled={busy}>
            <Sparkles size={14} /> {data ? 'Gerar novamente' : 'Gerar insights'}
          </Button>
          {data && (
            <Button variant="outline" onClick={onOpenCuration}>
              Ir para Curadoria Acadêmica →
            </Button>
          )}
        </div>
      </div>
    </Card>
  )
}
