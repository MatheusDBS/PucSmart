// Professor · Parâmetros (Figma anotado): fica só "Regras para Revisões e ChatBot" + observações livres.
// As regras de simulado foram para a aba Simulados (anotação "Adicionar em uma nova aba").
import { useEffect } from 'react'
import { Check, Loader2 } from 'lucide-react'
import { Button, Card, Chip, ErrorState, Loading } from '../../components/ui'
import { useSettingsForm } from '../../hooks/useSettingsForm'
import type { PedagogicalSettings } from '../../types/api'
import { useTeacherCtx } from './TeacherLayout'

const DEPTHS: [PedagogicalSettings['summary_depth'], string, string][] = [
  ['topicos_diretos', 'Tópicos diretos', 'Bullets objetivos com citações de página.'],
  ['explicativo', 'Explicativo detalhado', 'Parágrafos discursivos aprofundados.'],
  ['mapa_conceitual', 'Mapa conceitual em lista', 'Hierarquia relacional de conceitos.'],
]
const TONES: [PedagogicalSettings['summary_tone'], string][] = [['didatico', 'Didático'], ['neutro', 'Neutro'], ['formal', 'Formal / acadêmico']]
const SETTING_KEYS = ['summary_depth', 'summary_tone', 'custom_instructions'] as const

export default function TeacherSettings() {
  const { discipline, setHasUnsavedChanges } = useTeacherCtx()
  const { form, patch, save, saving, msg, loading, error, reload, isDirty } = useSettingsForm(discipline.discipline_id)
  const dirty = isDirty([...SETTING_KEYS])

  useEffect(() => {
    setHasUnsavedChanges(dirty)
    return () => setHasUnsavedChanges(false)
  }, [dirty, setHasUnsavedChanges])

  useEffect(() => {
    if (!dirty) return
    const h = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', h)
    return () => window.removeEventListener('beforeunload', h)
  }, [dirty])

  if (loading && !form) return <Loading />
  if (error) return <ErrorState message={error} onRetry={reload} />
  if (!form) return null

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="flex-1">
          <h1 className="text-lg font-semibold">Parâmetros da Disciplina (Configuração Única)</h1>
          <p className="text-sm text-muted">Defina uma vez os critérios pedagógicos de <b>{discipline.name}</b>. A IA aplicará essas regras para todos os alunos.</p>
        </div>
        {dirty ? (
          <Chip tone="warning">● Alterações não salvas</Chip>
        ) : form.updated_at ? (
          <span className="rounded-full border border-green-200 bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
            Última atualização: {new Date(form.updated_at).toLocaleString('pt-BR')}
          </span>
        ) : null}
      </div>

      <Card className="space-y-5 p-6">
        <h2 className="font-semibold">Regras para Revisões e ChatBot</h2>
        <div>
          <p className="mb-2 text-xs font-semibold text-muted">Formato padrão dos resumos</p>
          <div className="grid gap-3 md:grid-cols-3">
            {DEPTHS.map(([k, title, desc]) => (
              <button key={k} onClick={() => patch({ summary_depth: k })}
                className={`rounded-xl border-2 px-4 py-3 text-left ${form.summary_depth === k ? 'border-brand bg-brand-soft' : 'border-line'}`}>
                <p className={`text-sm font-semibold ${form.summary_depth === k ? 'text-brand' : ''}`}>{form.summary_depth === k ? '●' : '○'} {title}</p>
                <p className="text-xs text-muted">{desc}</p>
              </button>
            ))}
          </div>
        </div>
        <label className="block text-xs font-semibold text-muted">Tom dos resumos e respostas
          <select value={form.summary_tone} onChange={(e) => patch({ summary_tone: e.target.value as PedagogicalSettings['summary_tone'] })}
            className="mt-1 block rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink">
            {TONES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-muted">Observações livres do professor (opcional)
          <textarea value={form.custom_instructions} maxLength={2000} rows={3}
            onChange={(e) => patch({ custom_instructions: e.target.value })}
            placeholder="Ex.: Focar em exemplos práticos em Java e cobrar a diferença entre padrões criacionais e comportamentais."
            className="mt-1 block w-full rounded-lg border border-line px-3 py-2 text-sm text-ink outline-none focus:border-brand" />
        </label>
        <p className="text-xs text-muted">Estas preferências nunca desativam as regras de segurança: a IA continua restrita aos PDFs da disciplina e sempre cita a fonte.</p>
        <div className="flex flex-wrap items-center justify-end gap-3">
          {msg && <p className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-700'}`}>{msg.text}</p>}
          <Button onClick={() => save()} disabled={saving}>
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Salvar Parâmetros
          </Button>
        </div>
      </Card>
    </div>
  )
}
