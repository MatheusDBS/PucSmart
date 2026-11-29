import { useCallback, useEffect, useRef, useState } from 'react'
import { Navigate, Outlet, useLocation, useNavigate, useOutletContext, useParams } from 'react-router-dom'
import { Check, ChevronDown } from 'lucide-react'
import { AppShell } from '../../components/AppShell'
import { Modal } from '../../components/Overlay'
import { Button, EmptyState, ErrorState, Loading } from '../../components/ui'
import { useApi } from '../../hooks/useApi'
import { api } from '../../services/api'
import type { Discipline, DisciplineDetail } from '../../types/api'

const STORAGE_KEY = 'pucsmart.teacher.discipline'

function loadSavedDisciplineId(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

function saveDisciplineId(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY, id)
  } catch {
    /* armazenamento indisponível: segue só em memória */
  }
}

export interface TeacherCtx {
  discipline: DisciplineDetail
  disciplines: Discipline[]
  reloadDiscipline: () => void
  setHasUnsavedChanges: (dirty: boolean) => void
}

export const useTeacherCtx = () => useOutletContext<TeacherCtx>()

/** /professor → restaura a última disciplina selecionada (se ainda vinculada) ou abre a primeira. */
export function TeacherIndex() {
  const { data, error, loading, reload } = useApi(() => api.disciplines(), [])
  if (loading) return <Loading />
  if (error) return <div className="p-8"><ErrorState message={error} onRetry={reload} /></div>
  if (!data?.length) return <div className="p-8"><EmptyState title="Nenhuma disciplina cadastrada." /></div>
  const savedId = loadSavedDisciplineId()
  const target = data.find((d) => d.discipline_id === savedId) ?? data[0]
  return <Navigate to={`/professor/${target.discipline_id}/ras`} replace />
}

function DisciplineSelector({
  disciplines,
  currentId,
  activeDiscipline,
  onSelect,
}: {
  disciplines: Discipline[]
  currentId: string
  activeDiscipline?: Discipline | null
  onSelect: (disciplineId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const boxRef = useRef<HTMLDivElement>(null)
  const current = activeDiscipline ?? disciplines.find((d) => d.discipline_id === currentId)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (!current && disciplines.length === 0) return null

  return (
    <div ref={boxRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Selecionar disciplina ativa"
        className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink/80 transition hover:border-brand/50 hover:bg-white focus:outline-none focus:ring-2 focus:ring-brand/25"
      >
        <span>
          Disciplina ativa: <strong className="font-semibold text-ink">{current ? `${current.name} — ${current.class_name}` : currentId}</strong>
        </span>
        <ChevronDown size={14} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Disciplinas vinculadas"
          className="absolute left-0 z-40 mt-2 min-w-[280px] rounded-xl border border-line bg-white p-1.5 shadow-lg"
        >
          <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted">
            Disciplinas e turmas
          </p>
          {disciplines.map((d) => {
            const selected = d.discipline_id === currentId
            return (
              <button
                key={d.discipline_id}
                type="button"
                role="option"
                aria-selected={selected}
                onClick={() => {
                  setOpen(false)
                  if (!selected) onSelect(d.discipline_id)
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs transition ${
                  selected
                    ? 'bg-brand-soft font-semibold text-brand'
                    : 'text-ink hover:bg-surface'
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate">{d.name}</p>
                  <p className={`truncate text-[11px] ${selected ? 'text-brand/80' : 'text-muted'}`}>
                    {d.class_name} • {d.term}
                  </p>
                </div>
                {selected && <Check size={14} className="shrink-0 text-brand" />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

export default function TeacherLayout() {
  const { disciplineId = '' } = useParams()
  const nav = useNavigate()
  const { pathname } = useLocation()
  const list = useApi(() => api.disciplines(), [])
  const { data, error, loading, reload } = useApi(() => api.discipline(disciplineId), [disciplineId])
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false)
  const [pendingDisciplineId, setPendingDisciplineId] = useState<string | null>(null)

  useEffect(() => {
    setHasUnsavedChanges(false)
  }, [disciplineId])

  useEffect(() => {
    if (data?.discipline_id) saveDisciplineId(data.discipline_id)
  }, [data?.discipline_id])

  const activeSummary = data ?? list.data?.find((d) => d.discipline_id === disciplineId) ?? null
  const base = `/professor/${disciplineId}`
  const tabs = [
    { to: `${base}/ras`, label: 'Gerenciar RAs' },
    { to: `${base}/parametros`, label: 'Parâmetros' },
    { to: `${base}/simulados`, label: 'Simulados' },
    { to: `${base}/relatorio`, label: 'Relatório' },
  ]

  const currentTab = pathname.split('/')[3] || 'ras'

  const switchToDiscipline = useCallback((nextId: string) => {
    setPendingDisciplineId(null)
    setHasUnsavedChanges(false)
    saveDisciplineId(nextId)
    nav(`/professor/${nextId}/${currentTab}`)
  }, [currentTab, nav])

  const handleSelectDiscipline = (nextId: string) => {
    if (nextId === disciplineId) return
    if (hasUnsavedChanges) {
      setPendingDisciplineId(nextId)
      return
    }
    switchToDiscipline(nextId)
  }

  const unauthorized = Boolean(
    list.data && list.data.length > 0 && !list.data.some((d) => d.discipline_id === disciplineId),
  )

  return (
    <AppShell
      role="teacher"
      discipline={activeSummary}
      tabs={tabs}
      contextNode={(
        <DisciplineSelector
          disciplines={list.data ?? (activeSummary ? [activeSummary] : [])}
          currentId={disciplineId}
          activeDiscipline={activeSummary}
          onSelect={handleSelectDiscipline}
        />
      )}
    >
      {unauthorized && !loading ? (
        <ErrorState
          message="Você não tem autorização para acessar esta disciplina ou ela não existe."
          onRetry={() => switchToDiscipline(list.data![0].discipline_id)}
        />
      ) : loading ? (
        <Loading label="Carregando dados da disciplina…" />
      ) : error ? (
        <ErrorState message={error} onRetry={reload} />
      ) : data ? (
        <Outlet
          key={disciplineId}
          context={{
            discipline: data,
            disciplines: list.data ?? [data],
            reloadDiscipline: reload,
            setHasUnsavedChanges,
          } satisfies TeacherCtx}
        />
      ) : null}

      {pendingDisciplineId && (
        <Modal
          title="Alterações não salvas"
          onClose={() => setPendingDisciplineId(null)}
          footer={(
            <>
              <Button variant="outline" onClick={() => setPendingDisciplineId(null)}>Cancelar</Button>
              <Button onClick={() => switchToDiscipline(pendingDisciplineId)}>Descartar e trocar</Button>
            </>
          )}
        >
          <p className="text-sm text-ink/85">
            Existem alterações não salvas na disciplina atual. Se você trocar de disciplina agora, essas alterações serão perdidas.
          </p>
        </Modal>
      )}
    </AppShell>
  )
}
