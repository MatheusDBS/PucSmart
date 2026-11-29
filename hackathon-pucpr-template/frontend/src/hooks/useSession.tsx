// Sessão demonstrativa: RA (matrícula) do aluno. Não é autenticação (ver docs/ARCHITECTURE.md).
import { createContext, useContext, useState, type ReactNode } from 'react'
import type { Student } from '../types/api'

interface Session {
  student: Student | null
  setStudent: (s: Student | null) => void
}

const Ctx = createContext<Session | null>(null)
const KEY = 'pucsmart.student'

function load(): Student | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Student) : null
  } catch {
    return null
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [student, set] = useState<Student | null>(load)
  const setStudent = (s: Student | null) => {
    set(s)
    try {
      if (s) sessionStorage.setItem(KEY, JSON.stringify(s))
      else sessionStorage.removeItem(KEY)
    } catch { /* armazenamento indisponível: segue só em memória */ }
  }
  return <Ctx.Provider value={{ student, setStudent }}>{children}</Ctx.Provider>
}

export function useSession() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSession fora do SessionProvider')
  return c
}
