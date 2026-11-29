import { useEffect, useState } from 'react'
import { api } from '../services/api'
import type { PedagogicalSettings } from '../types/api'
import { useApi } from './useApi'

type Editable = keyof Omit<PedagogicalSettings, 'discipline_id' | 'updated_at'>

/** Formulário dos parâmetros pedagógicos (configuração única). Cada tela edita uma parte; salva tudo junto.
 *  `saved` é sempre o que está PERSISTIDO no servidor; `form` é o rascunho em edição. */
export function useSettingsForm(disciplineId: string) {
  const loaded = useApi(() => api.settings(disciplineId), [disciplineId])
  const [form, setForm] = useState<PedagogicalSettings | null>(null)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    setForm(null)
    setMsg(null)
  }, [disciplineId])

  useEffect(() => { if (loaded.data) setForm(loaded.data) }, [loaded.data])

  const patch = (p: Partial<PedagogicalSettings>) => setForm((f) => (f ? { ...f, ...p } : f))

  /** Há diferença entre o rascunho e o que está salvo (considerando só os campos informados). */
  const isDirty = (keys: Editable[]) =>
    !!form && !!loaded.data && keys.some((k) => JSON.stringify(form[k]) !== JSON.stringify(loaded.data![k]))

  /** Salva e só confirma sucesso depois da resposta do servidor. Retorna true se salvou. */
  async function save(successText = 'Parâmetros salvos. A IA aplicará estas regras nas próximas gerações.') {
    if (!form) return false
    setSaving(true)
    setMsg(null)
    try {
      const body: Partial<PedagogicalSettings> = { ...form }
      delete body.discipline_id
      delete body.updated_at
      const saved = await api.saveSettings(disciplineId, body as Omit<PedagogicalSettings, 'discipline_id' | 'updated_at'>)
      setForm(saved)
      loaded.setData(saved)
      setMsg({ ok: true, text: successText })
      return true
    } catch (e) {
      setMsg({ ok: false, text: `Não foi possível salvar: ${(e as Error).message}` })
      return false
    } finally {
      setSaving(false)
    }
  }

  return {
    form, saved: loaded.data, patch, save, saving, msg, clearMsg: () => setMsg(null), isDirty,
    loading: loaded.loading, error: loaded.error, reload: loaded.reload,
  }
}
