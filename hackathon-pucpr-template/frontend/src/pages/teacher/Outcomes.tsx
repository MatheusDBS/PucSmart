// Professor · Gerenciar RAs: cards por Resultado de Aprendizagem com redirecionamento para Módulos.
import { useNavigate } from 'react-router-dom'
import { AlertCircle, CheckCircle2, FolderOpen, Loader2 } from 'lucide-react'
import { Button, Card, Chip } from '../../components/ui'
import type { SyncStatus } from '../../types/api'
import { useTeacherCtx } from './TeacherLayout'

const SYNC_META: Record<SyncStatus, { label: string; cls: string; icon: 'ok' | 'spin' | 'empty' | 'err' }> = {
  synced: { label: 'Materiais sincronizados', cls: 'text-green-700 bg-green-50 border-green-200', icon: 'ok' },
  indexing: { label: 'Indexação em andamento', cls: 'text-amber-700 bg-amber-50 border-amber-200', icon: 'spin' },
  empty: { label: 'Nenhum material vinculado', cls: 'text-muted bg-surface border-line', icon: 'empty' },
  error: { label: 'Erro de sincronização', cls: 'text-red-700 bg-red-50 border-red-200', icon: 'err' },
}

export default function Outcomes() {
  const { discipline } = useTeacherCtx()
  const nav = useNavigate()

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold">Gerenciar RAs</h1>
        <p className="text-sm text-muted">
          Os PDFs publicados na aba <b>Módulos</b> de <b>{discipline.name}</b> são sincronizados automaticamente com o PUC Smart por Resultado de Aprendizagem.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {discipline.outcomes.map((o) => {
          const sync = SYNC_META[o.sync_status ?? 'empty']
          return (
            <Card key={o.outcome_id} className="p-5">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{discipline.name} — {o.outcome_id}</p>
                  <p className="text-xs text-muted">{o.name}</p>
                </div>
                <Chip tone="ai">{o.outcome_id}</Chip>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-ink/80">
                <span>
                  <b>{o.material_count}</b> {o.material_count === 1 ? 'PDF autorizado' : 'PDFs autorizados'} • <b>{o.quiz_count}</b> simulados
                </span>
                <span className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${sync.cls}`}>
                  {sync.icon === 'ok' && <CheckCircle2 size={12} />}
                  {sync.icon === 'spin' && <Loader2 size={12} className="animate-spin" />}
                  {sync.icon === 'empty' && <FolderOpen size={12} />}
                  {sync.icon === 'err' && <AlertCircle size={12} />}
                  {sync.label}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => nav(`../modulos?ra=${o.outcome_id}`)}>
                  Gerenciar Materiais
                </Button>
                <Button variant="outline" onClick={() => nav('../parametros')}>Parâmetros</Button>
                <Button variant="outline" onClick={() => nav(`../relatorio?ra=${o.outcome_id}`)}>Relatório</Button>
                <Button variant="soft" onClick={() => nav(`../simulados?ra=${o.outcome_id}`)}>Gerar Simulado</Button>
              </div>
            </Card>
          )
        })}
      </div>
    </div>
  )
}
