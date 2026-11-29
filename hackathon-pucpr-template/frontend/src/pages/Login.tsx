// Identificação demonstrativa por RA (matrícula). Não é autenticação de produção.
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Sparkles } from 'lucide-react'
import { api } from '../services/api'
import { useSession } from '../hooks/useSession'
import { Button, Card } from '../components/ui'

export default function Login() {
  const [ra, setRa] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const { setStudent } = useSession()
  const nav = useNavigate()

  async function submit(e: FormEvent) {
    e.preventDefault()
    const value = ra.trim()
    if (!value) return
    setBusy(true)
    setError(null)
    try {
      setStudent(await api.student(value))
      nav('/aluno')
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid min-h-screen place-items-center bg-surface px-4">
      <Card className="w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-lg bg-gradient-to-br from-brand to-rail text-white">
            <Sparkles size={20} />
          </div>
          <div>
            <p className="text-lg font-bold">PUC Smart</p>
            <p className="text-xs text-muted">Inteligência pedagógica sobre os materiais do AVA</p>
          </div>
        </div>
        <form onSubmit={submit} className="space-y-3">
          <label className="block text-sm font-medium" htmlFor="ra">RA (matrícula)</label>
          <input
            id="ra"
            inputMode="numeric"
            autoFocus
            value={ra}
            onChange={(e) => setRa(e.target.value.replace(/\s/g, ''))}
            placeholder="Ex.: 20260001"
            className="w-full rounded-lg border border-line px-3 py-2.5 text-sm outline-none focus:border-brand"
          />
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button type="submit" className="w-full" disabled={busy || !ra.trim()}>
            {busy && <Loader2 size={14} className="animate-spin" />} Entrar como aluno
          </Button>
        </form>
        <Button variant="outline" className="mt-3 w-full" onClick={() => nav('/professor')}>
          Entrar como professor (demo)
        </Button>
        <p className="mt-6 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Ambiente demonstrativo com dados fictícios. RAs de teste: 20260001, 20260002, 20260003, 00260004.
          A integração real com Canvas/LTI/SSO é visão futura.
        </p>
      </Card>
    </div>
  )
}
