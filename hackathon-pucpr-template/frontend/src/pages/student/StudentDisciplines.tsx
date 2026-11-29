import { Navigate, useNavigate } from 'react-router-dom'
import { BookOpen } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Card, EmptyState, ErrorState, Loading } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useSession } from '../../hooks/useSession'
import { api } from '../../services/api'

export default function StudentDisciplines() {
  const { student } = useSession()
  const nav = useNavigate()
  const { data, error, loading, reload } = useApi(
    () => (student ? api.studentDisciplines(student.ra) : Promise.resolve([])),
    [student?.ra],
  )
  if (!student) return <Navigate to="/" replace />

  return (
    <AppShell role="student" tabs={[]} context={student.name}>
      <h1 className="mb-1 text-xl font-semibold">Olá, {student.name.split(' ')[0]}</h1>
      <p className="mb-5 text-sm text-muted">Selecione a disciplina para abrir o caderno inteligente.</p>
      {loading && <Loading />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data && data.length === 0 && <EmptyState title="Nenhuma disciplina vinculada a este RA." />}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((d) => (
          <button key={d.discipline_id} onClick={() => nav(`/aluno/${d.discipline_id}/materiais`)} className="text-left">
            <Card className="p-5 transition hover:border-brand">
              <BookOpen className="mb-3 text-brand" size={20} />
              <p className="font-semibold">{d.name}</p>
              <p className="text-xs text-muted">{d.class_name} • {d.professor_name}</p>
            </Card>
          </button>
        ))}
      </div>
    </AppShell>
  )
}
