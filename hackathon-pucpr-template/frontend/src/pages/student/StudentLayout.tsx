import { Navigate, Outlet, useOutletContext, useParams } from 'react-router-dom'
import { AppShell } from '../../components/AppShell'
import { ErrorState, Loading } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { useSession } from '../../hooks/useSession'
import { api } from '../../services/api'
import type { DisciplineDetail, Student } from '../../types/api'

export interface StudentCtx { student: Student; discipline: DisciplineDetail }
export const useStudentCtx = () => useOutletContext<StudentCtx>()

export default function StudentLayout() {
  const { disciplineId = '' } = useParams()
  const { student } = useSession()
  const { data, error, loading, reload } = useApi(
    () => (student ? api.discipline(disciplineId, student.ra) : Promise.reject(new Error('sem sessão'))),
    [disciplineId, student?.ra],
  )
  if (!student) return <Navigate to="/" replace />

  const base = `/aluno/${disciplineId}`
  const tabs = [
    { to: `${base}/materiais`, label: 'Materiais' },
    { to: `${base}/revisoes`, label: 'Revisões' },
    { to: `${base}/simulados`, label: 'Simulados' },
    { to: `${base}/chatbot`, label: 'ChatBot' },
  ]
  return (
    <AppShell
      role="student"
      discipline={data}
      tabs={tabs}
      context={data ? `${student.name} • ${data.name} (${data.class_name})` : student.name}
    >
      {loading && !data && <Loading />}
      {error && <ErrorState message={error} onRetry={reload} />}
      {data && <Outlet context={{ student, discipline: data } satisfies StudentCtx} />}
    </AppShell>
  )
}
