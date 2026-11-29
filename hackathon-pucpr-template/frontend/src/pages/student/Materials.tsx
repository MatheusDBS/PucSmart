// Aluno · Materiais (Figma): PDFs agrupados por RA (Resultado de Aprendizagem).
// Ajustes anotados: sem busca semântica, sem "Foco da próxima avaliação", sem "Praticar no simulado" por PDF.
import { useNavigate } from 'react-router-dom'
import { Card, Chip, EmptyState, ErrorState, Loading, statusChip } from '../../components/ui'
import { Button } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import { useStudentCtx } from './StudentLayout'

export default function Materials() {
  const { student, discipline } = useStudentCtx()
  const nav = useNavigate()
  const { data, error, loading, reload } = useApi(
    () => api.materials(discipline.discipline_id, { ra: student.ra }),
    [discipline.discipline_id, student.ra],
  )

  if (loading) return <Loading label="Carregando materiais…" />
  if (error) return <ErrorState message={error} onRetry={reload} />
  const mats = data ?? []

  return (
    <div className="space-y-6">
      {discipline.assessment_topics.length > 0 && (
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted">
          Conteúdos previstos para avaliação (definidos pelo professor):
          {discipline.assessment_topics.map((t) => <Chip key={t} tone="brand">★ {t}</Chip>)}
        </p>
      )}
      <h2 className="text-base font-semibold">Materiais da Disciplina ({mats.length} PDFs)</h2>
      {mats.length === 0 && (
        <EmptyState title="O professor ainda não publicou materiais nesta disciplina." hint="Assim que um PDF for enviado, ele aparece aqui automaticamente." />
      )}
      {discipline.outcomes.map((o) => {
        const list = mats.filter((m) => m.outcome_id === o.outcome_id)
        if (list.length === 0) return null
        return (
          <section key={o.outcome_id} className="space-y-2">
            <p className="text-sm font-semibold">{o.outcome_id} <span className="font-normal text-muted">— {o.name}</span></p>
            {list.map((m) => (
              <Card key={m.material_id} className="flex flex-wrap items-center gap-4 px-5 py-4">
                <div className="grid h-10 w-10 place-items-center rounded-lg bg-brand-soft text-xs font-bold text-brand">PDF</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{m.filename}</p>
                  <p className="text-xs text-muted">
                    {m.page_count} páginas • Postado em {new Date(m.created_at).toLocaleDateString('pt-BR')}
                  </p>
                </div>
                {m.processing_status !== 'ready' && statusChip(m.processing_status)}
                <Button variant="outline" disabled={m.processing_status !== 'ready'}
                  onClick={() => window.open(api.viewerUrl(m.material_id, student.ra), '_blank')}>
                  Visualizar PDF
                </Button>
                <Button variant="soft" disabled={m.processing_status !== 'ready'}
                  onClick={() => nav(`../revisoes?material=${m.material_id}`)}>
                  Gerar Revisão
                </Button>
              </Card>
            ))}
          </section>
        )
      })}
    </div>
  )
}
