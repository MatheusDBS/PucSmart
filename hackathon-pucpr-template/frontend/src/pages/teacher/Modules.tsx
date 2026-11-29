// Aba Módulos do AVA: fonte oficial de materiais da disciplina, sincronizada automaticamente com o PUC Smart.
import { useEffect, useRef, useState, type DragEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, FileText, Loader2, RefreshCw, ShieldCheck, ShieldOff, Upload } from 'lucide-react'
import { Button, Card, Chip, EmptyState, ErrorState, Loading, statusChip } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { LearningOutcome, Material } from '../../types/api'
import { useTeacherCtx } from './TeacherLayout'

function ModuleSection({
  disciplineId,
  title,
  subtitle,
  outcome,
  outcomes,
  materials,
  highlighted,
  onChanged,
}: {
  disciplineId: string
  title: string
  subtitle: string
  outcome: LearningOutcome | null
  outcomes: LearningOutcome[]
  materials: Material[]
  highlighted: boolean
  onChanged: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [updatingId, setUpdatingId] = useState<string | null>(null)
  const [msg, setMsg] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null)
  const [drag, setDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)
  const replaceRef = useRef<HTMLInputElement>(null)
  const [replaceTargetId, setReplaceTargetId] = useState<string | null>(null)
  const sectionRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (highlighted && sectionRef.current) {
      sectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [highlighted])

  async function sendFiles(files: File[]) {
    if (!files.length) return
    setBusy(true)
    setMsg(null)
    try {
      const res = await api.uploadMaterials(disciplineId, outcome?.outcome_id ?? null, files, {
        module_id: outcome ? `MOD-${outcome.outcome_id}` : 'MOD-GERAL',
        module_name: title,
        ai_enabled: true,
      })
      const bad = res.filter((m) => m.processing_status !== 'ready')
      setMsg(bad.length
        ? { tone: 'danger', text: `${bad.map((m) => m.filename).join(', ')}: ${bad[0].error ?? 'erro na indexação'}` }
        : { tone: 'success', text: `${res.length} PDF(s) publicado(s) no módulo e sincronizado(s) com o PUC Smart.` })
      onChanged()
    } catch (e) {
      setMsg({ tone: 'danger', text: (e as Error).message })
    } finally {
      setBusy(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  async function toggleAi(m: Material) {
    setUpdatingId(m.material_id)
    setMsg(null)
    try {
      await api.updateMaterial(disciplineId, m.material_id, { ai_enabled: !m.ai_enabled })
      setMsg({
        tone: 'success',
        text: !m.ai_enabled
          ? `"${m.filename}" autorizado e sincronizado com a base de conhecimento da IA.`
          : `"${m.filename}" desautorizado e removido da base de conhecimento da IA.`,
      })
      onChanged()
    } catch (e) {
      setMsg({ tone: 'danger', text: (e as Error).message })
    } finally {
      setUpdatingId(null)
    }
  }

  async function changeOutcome(m: Material, newOutcomeId: string) {
    setUpdatingId(m.material_id)
    setMsg(null)
    try {
      await api.updateMaterial(disciplineId, m.material_id, { outcome_id: newOutcomeId || null })
      setMsg({
        tone: 'success',
        text: newOutcomeId
          ? `"${m.filename}" vinculado ao ${newOutcomeId} e sincronizado.`
          : `Vínculo de "${m.filename}" com RA removido.`,
      })
      onChanged()
    } catch (e) {
      setMsg({ tone: 'danger', text: (e as Error).message })
    } finally {
      setUpdatingId(null)
    }
  }

  async function handleReplaceFile(file: File | undefined) {
    if (!file || !replaceTargetId) return
    setUpdatingId(replaceTargetId)
    setMsg(null)
    try {
      const updated = await api.replaceMaterialFile(disciplineId, replaceTargetId, file)
      setMsg({
        tone: updated.processing_status === 'ready' ? 'success' : 'danger',
        text: updated.processing_status === 'ready'
          ? `"${updated.filename}" atualizado e reindexado na base da IA.`
          : `${updated.filename}: ${updated.error ?? 'falha ao reindexar'}`,
      })
      onChanged()
    } catch (e) {
      setMsg({ tone: 'danger', text: (e as Error).message })
    } finally {
      setUpdatingId(null)
      setReplaceTargetId(null)
      if (replaceRef.current) replaceRef.current.value = ''
    }
  }

  async function remove(m: Material) {
    if (!confirm(`Remover "${m.filename}" deste módulo? O arquivo também será removido da base de conhecimento do PUC Smart.`)) return
    setUpdatingId(m.material_id)
    setMsg(null)
    try {
      await api.deleteMaterial(disciplineId, m.material_id)
      setMsg({ tone: 'success', text: `"${m.filename}" removido do módulo e da base da IA.` })
      onChanged()
    } catch (e) {
      setMsg({ tone: 'danger', text: (e as Error).message })
    } finally {
      setUpdatingId(null)
    }
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDrag(false)
    sendFiles(Array.from(e.dataTransfer.files))
  }

  const authorizedPages = materials
    .filter((m) => m.ai_enabled && m.processing_status === 'ready')
    .reduce((sum, m) => sum + m.page_count, 0)

  return (
    <div ref={sectionRef}>
      <Card className={`p-5 ${highlighted ? '!border-brand ring-1 ring-brand' : ''}`}>
        <div className="mb-4 flex flex-wrap items-start gap-2">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-semibold">{title}</h2>
              {outcome && <Chip tone="ai">{outcome.outcome_id}</Chip>}
            </div>
            <p className="text-xs text-muted">{subtitle}</p>
          </div>
          <Chip tone={authorizedPages > 0 ? 'success' : 'neutral'}>
            {authorizedPages} {authorizedPages === 1 ? 'página na base IA' : 'páginas na base IA'}
          </Chip>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDrag(true) }}
          onDragLeave={() => setDrag(false)}
          onDrop={onDrop}
          className={`flex flex-wrap items-center gap-4 rounded-xl border-2 border-dashed px-5 py-3.5 ${
            drag ? 'border-brand bg-brand-soft' : 'border-line'
          }`}
        >
          <div className="grid h-9 w-9 place-items-center rounded-full bg-brand-soft text-brand">
            {busy ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
          </div>
          <div className="min-w-[200px] flex-1">
            <p className="text-sm font-medium">{busy ? 'Publicando e indexando PDF…' : 'Publicar PDF neste módulo'}</p>
            <p className="text-xs text-muted">Arraste aqui ou selecione arquivos .pdf (máx. 20 MB cada). A sincronização com a IA é automática.</p>
          </div>
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={(e) => sendFiles(Array.from(e.target.files ?? []))}
          />
          <Button variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            Adicionar PDF
          </Button>
        </div>

        <input
          ref={replaceRef}
          type="file"
          accept="application/pdf,.pdf"
          hidden
          onChange={(e) => handleReplaceFile(e.target.files?.[0])}
        />

        {msg && (
          <p className={`mt-3 rounded-lg px-3 py-2 text-sm ${
            msg.tone === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'
          }`}>
            {msg.text}
          </p>
        )}

        <div className="mt-4">
          {materials.length === 0 ? (
            <EmptyState
              title="Nenhum PDF publicado neste módulo."
              hint="Adicione um arquivo acima para sincronizar automaticamente com o PUC Smart."
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-surface text-left text-[11px] uppercase tracking-wide text-muted">
                  <tr>
                    <th className="px-3 py-2">Material</th>
                    <th className="px-3 py-2">Vínculo RA</th>
                    <th className="px-3 py-2">Indexação</th>
                    <th className="px-3 py-2">Uso pela IA</th>
                    <th className="px-3 py-2 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {materials.map((m) => {
                    const rowBusy = updatingId === m.material_id
                    return (
                      <tr key={m.material_id} className="border-t border-line">
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-2 font-medium">
                            <FileText size={14} className="shrink-0 text-muted" />
                            <span>{m.filename}</span>
                          </div>
                          <p className="text-xs text-muted">
                            {m.page_count} págs. • {new Date(m.created_at).toLocaleDateString('pt-BR')}
                          </p>
                        </td>
                        <td className="px-3 py-3">
                          <select
                            aria-label={`Vincular RA para ${m.filename}`}
                            disabled={rowBusy}
                            value={m.outcome_id ?? ''}
                            onChange={(e) => changeOutcome(m, e.target.value)}
                            className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs text-ink"
                          >
                            <option value="">Sem vínculo com RA</option>
                            {outcomes.map((o) => (
                              <option key={o.outcome_id} value={o.outcome_id}>
                                {o.outcome_id} — {o.name}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3 py-3" title={m.error ?? ''}>
                          {statusChip(m.processing_status)}
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            disabled={rowBusy}
                            onClick={() => toggleAi(m)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                              m.ai_enabled
                                ? 'border-green-200 bg-green-50 text-green-700 hover:bg-green-100'
                                : 'border-line bg-surface text-muted hover:text-ink'
                            }`}
                          >
                            {m.ai_enabled ? <ShieldCheck size={13} /> : <ShieldOff size={13} />}
                            {m.ai_enabled ? 'Autorizado' : 'Desautorizado'}
                          </button>
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            className="mr-3 text-xs text-ink/70 hover:underline"
                            onClick={() => window.open(api.viewerUrl(m.material_id), '_blank')}
                          >
                            Ver
                          </button>
                          <button
                            type="button"
                            disabled={rowBusy}
                            className="mr-3 inline-flex items-center gap-1 text-xs text-ink/70 hover:underline"
                            onClick={() => {
                              setReplaceTargetId(m.material_id)
                              replaceRef.current?.click()
                            }}
                          >
                            <RefreshCw size={11} /> Atualizar
                          </button>
                          <button
                            type="button"
                            disabled={rowBusy}
                            className="text-xs font-medium text-brand hover:underline"
                            onClick={() => remove(m)}
                          >
                            Remover
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </Card>
    </div>
  )
}

export default function TeacherModules() {
  const { discipline, reloadDiscipline } = useTeacherCtx()
  const nav = useNavigate()
  const [params] = useSearchParams()
  const focusRa = params.get('ra')
  const { data, error, loading, reload } = useApi(
    () => api.materials(discipline.discipline_id),
    [discipline.discipline_id],
  )

  const handleChanged = () => {
    reload()
    reloadDiscipline()
  }

  const unlinked = (data ?? []).filter((m) => !m.outcome_id)

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-semibold">Módulos do AVA — {discipline.name}</h1>
            <Chip tone="success">
              <CheckCircle2 size={12} /> Sincronizado com PUC Smart
            </Chip>
          </div>
          <p className="text-sm text-muted">
            Fonte oficial de materiais da turma <b>{discipline.class_name}</b>. PDFs publicados e autorizados aqui alimentam automaticamente ChatBot, Revisões e Simulados.
          </p>
        </div>
        <Button variant="outline" onClick={() => nav('../ras')}>
          <ArrowLeft size={14} /> Voltar para Gerenciar RAs
        </Button>
      </div>

      {loading && !data && <Loading label="Carregando módulos da disciplina…" />}
      {error && <ErrorState message={error} onRetry={reload} />}

      {data && (
        <div className="space-y-4">
          {discipline.outcomes.map((o, idx) => (
            <ModuleSection
              key={o.outcome_id}
              disciplineId={discipline.discipline_id}
              title={`Módulo ${idx + 1} — ${o.name}`}
              subtitle={o.description || `Materiais vinculados ao ${o.outcome_id}.`}
              outcome={o}
              outcomes={discipline.outcomes}
              materials={data.filter((m) => m.outcome_id === o.outcome_id)}
              highlighted={focusRa === o.outcome_id}
              onChanged={handleChanged}
            />
          ))}

          {unlinked.length > 0 && (
            <ModuleSection
              disciplineId={discipline.discipline_id}
              title="Materiais sem vínculo com RA"
              subtitle="Associe cada PDF a um Resultado de Aprendizagem para organizá-lo nos cards e simulados por RA."
              outcome={null}
              outcomes={discipline.outcomes}
              materials={unlinked}
              highlighted={false}
              onChanged={handleChanged}
            />
          )}
        </div>
      )}
    </div>
  )
}
