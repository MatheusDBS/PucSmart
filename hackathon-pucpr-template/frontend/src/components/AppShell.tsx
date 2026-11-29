// Moldura do Figma: trilho do Canvas + navegação do curso + cabeçalho PUC Smart + abas.
// Os itens do Canvas (Conta, Painel, Avisos…) são decorativos: simulam o AVA (integração real = visão futura).
import type { ReactNode } from 'react'
import { NavLink, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen, CalendarDays, CircleHelp, CircleUser, Clock, Inbox, LayoutGrid, LogOut, Sparkles,
} from 'lucide-react'
import type { Discipline } from '../types/api'
import { useSession } from '../hooks/useSession'

const rail = [
  { icon: CircleUser, label: 'Conta' },
  { icon: LayoutGrid, label: 'Painel' },
  { icon: BookOpen, label: 'Cursos', active: true },
  { icon: CalendarDays, label: 'Calendário' },
  { icon: Inbox, label: 'Entrada' },
  { icon: Clock, label: 'Histórico' },
]
const courseNav = ['Página Inicial', 'Avisos', 'Módulos', 'Tarefas', 'Notas', 'Pessoas', 'Arquivos', 'Lucid']

export interface Tab { to: string; label: string }

export function AppShell({
  role, discipline, tabs, context, contextNode, actions, children,
}: {
  role: 'student' | 'teacher'
  discipline?: Discipline | null
  tabs: Tab[]
  context?: string
  contextNode?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  const nav = useNavigate()
  const { pathname } = useLocation()
  const { student, setStudent } = useSession()
  const inModules = role === 'teacher' && pathname.endsWith('/modulos')

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Trilho do Canvas */}
      <aside className="hidden w-[72px] shrink-0 flex-col items-center overflow-y-auto bg-rail pb-4 text-white md:flex">
        <div className="my-3 grid h-11 w-11 place-items-center rounded-lg bg-puc text-xs font-extrabold tracking-wide">PUC</div>
        {rail.map(({ icon: Icon, label, active }) => (
          <div
            key={label}
            className={`flex w-full flex-col items-center gap-1 py-3 text-[11px] ${active ? 'bg-white text-rail' : 'text-white/85'}`}
          >
            <Icon size={20} strokeWidth={1.6} /> {label}
          </div>
        ))}
        <div className="mt-auto flex flex-col items-center gap-1 text-[11px] text-white/85">
          <CircleHelp size={20} strokeWidth={1.6} /> Ajuda
        </div>
      </aside>

      {/* Navegação do curso */}
      <aside className="hidden w-[210px] shrink-0 overflow-y-auto border-r border-line bg-white px-4 py-5 lg:block">
        <p className="text-[11px] uppercase tracking-wide text-muted">{discipline?.term || '2026/2'} • Graduação</p>
        <p className="font-semibold">{discipline?.name ?? 'PUC Smart'}</p>
        <p className="mb-6 text-xs text-muted">{discipline?.class_name}</p>
        <nav className="space-y-1 text-sm">
          {courseNav.map((i) => {
            if (i === 'Módulos' && role === 'teacher' && discipline) {
              return (
                <NavLink
                  key={i}
                  to={`/professor/${discipline.discipline_id}/modulos`}
                  className={({ isActive }) =>
                    `block rounded-md px-2 py-2 transition ${
                      isActive
                        ? 'border-l-2 border-brand bg-brand-soft font-semibold text-brand'
                        : 'text-ink/80 hover:bg-surface hover:text-ink'
                    }`
                  }
                >
                  {i}
                </NavLink>
              )
            }
            return <p key={i} className="px-2 py-2 text-ink/80">{i}</p>
          })}
          <div className="!mt-3 border-t border-line pt-3">
            {role === 'teacher' && discipline ? (
              <NavLink
                to={`/professor/${discipline.discipline_id}/ras`}
                className={`flex items-center gap-2 rounded-md px-3 py-2 font-semibold transition ${
                  !inModules
                    ? 'border-l-2 border-brand bg-brand-soft text-brand'
                    : 'text-ink/80 hover:bg-surface hover:text-ink'
                }`}
              >
                <Sparkles size={16} /> PUC Smart
              </NavLink>
            ) : (
              <p className="flex items-center gap-2 rounded-md border-l-2 border-brand bg-brand-soft px-3 py-2 font-semibold text-brand">
                <Sparkles size={16} /> PUC Smart
              </p>
            )}
          </div>
        </nav>
      </aside>

      {/* Área do PUC Smart */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="border-b border-line bg-white px-4 pt-4 md:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-gradient-to-br from-brand to-rail text-white">
              <Sparkles size={18} />
            </div>
            <span className="text-lg font-bold">PUC Smart</span>
            {contextNode ?? (context && (
              <span className="rounded-full border border-line bg-surface px-3 py-1 text-xs text-ink/80">{context}</span>
            ))}
            <div className="ml-auto flex items-center gap-2">
              {actions}
              <div className="flex rounded-full border border-line bg-surface p-1 text-sm">
                <button
                  onClick={() => nav('/professor')}
                  className={`rounded-full px-4 py-1 ${role === 'teacher' ? 'bg-rail-dark font-semibold text-white' : 'text-muted'}`}
                >
                  Professor
                </button>
                <button
                  onClick={() => nav(student ? '/aluno' : '/')}
                  className={`rounded-full px-4 py-1 ${role === 'student' ? 'bg-rail-dark font-semibold text-white' : 'text-muted'}`}
                >
                  Aluno (RA)
                </button>
              </div>
              {role === 'student' && student && (
                <button
                  title="Sair"
                  onClick={() => { setStudent(null); nav('/') }}
                  className="rounded-full p-2 text-muted hover:bg-surface"
                >
                  <LogOut size={16} />
                </button>
              )}
            </div>
          </div>
          <nav className="mt-3 flex gap-6 overflow-x-auto text-sm">
            {tabs.map((t) => (
              <NavLink
                key={t.to}
                to={t.to}
                className={({ isActive }) =>
                  `whitespace-nowrap border-b-2 pb-2.5 ${isActive ? 'border-brand font-medium text-brand' : 'border-transparent text-ink/70 hover:text-ink'}`
                }
              >
                {t.label}
              </NavLink>
            ))}
          </nav>
        </header>
        <main className="flex-1 overflow-y-auto bg-surface px-4 py-6 md:px-8">{children}</main>
      </div>
    </div>
  )
}
