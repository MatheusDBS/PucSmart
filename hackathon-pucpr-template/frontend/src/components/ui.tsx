// Componentes base do sistema visual do Figma.
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { AlertTriangle, FileText, Inbox, Loader2, WifiOff } from 'lucide-react'
import type { Reference } from '../types/api'

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-line bg-white ${className}`}>{children}</div>
}

type Variant = 'primary' | 'outline' | 'soft' | 'dark'
const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-dark',
  outline: 'border border-line bg-white text-ink hover:bg-surface',
  soft: 'border border-brand/20 bg-brand-soft text-brand hover:bg-brand/10',
  dark: 'bg-rail-dark text-white hover:bg-rail',
}

export function Button({ variant = 'primary', className = '', ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...p}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    />
  )
}

type ChipTone = 'neutral' | 'brand' | 'success' | 'warning' | 'danger' | 'ai'
const tones: Record<ChipTone, string> = {
  neutral: 'bg-surface text-muted border-line',
  brand: 'bg-brand-soft text-brand border-brand/20',
  success: 'bg-green-50 text-green-700 border-green-200',
  warning: 'bg-amber-50 text-amber-700 border-amber-200',
  danger: 'bg-red-50 text-red-700 border-red-200',
  ai: 'bg-ai text-rail border-ai-line',
}

export function Chip({ tone = 'neutral', children }: { tone?: ChipTone; children: ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>
}

/** Chip de citação clicável: "Arquivo.pdf · pág. N". */
export function CitationChip({ r, active, onClick }: { r: Reference; active?: boolean; onClick?: () => void }) {
  return (
    <button
      onClick={onClick}
      title={r.excerpt}
      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-xs font-medium transition ${
        active ? 'bg-rail-dark text-white' : 'bg-cite text-cite-ink hover:bg-ai-line'
      }`}
    >
      <FileText size={12} /> {r.filename} · pág. {r.page}
    </button>
  )
}

export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="flex items-center gap-2 py-10 text-sm text-muted justify-center">
      <Loader2 size={16} className="animate-spin" /> {label}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const offline = message.startsWith('Sem conexão')
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-6 py-8 text-center text-sm text-red-700">
      {offline ? <WifiOff size={20} /> : <AlertTriangle size={20} />}
      <p>{message}</p>
      {onRetry && <Button variant="outline" onClick={onRetry}>Tentar novamente</Button>}
    </div>
  )
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <Inbox size={22} className="text-muted" />
      <p className="text-sm font-medium">{title}</p>
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  )
}

/** Placeholder honesto para telas das próximas etapas (não simula funcionalidade). */
export function ComingNext({ title, items }: { title: string; items: string[] }) {
  return (
    <Card className="p-6">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        <Chip tone="warning">Em implementação</Chip>
      </div>
      <p className="mb-3 text-sm text-muted">Tela prevista no Figma; será conectada aos endpoints na próxima etapa.</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
        {items.map((i) => <li key={i}>{i}</li>)}
      </ul>
    </Card>
  )
}

export function statusChip(status: string) {
  switch (status) {
    case 'ready': return <Chip tone="success">✓ Indexado na Base IA</Chip>
    case 'processing': return <Chip tone="warning"><Loader2 size={11} className="animate-spin" /> Processando…</Chip>
    case 'no_text': return <Chip tone="danger">Sem texto extraível</Chip>
    default: return <Chip tone="danger">Erro no processamento</Chip>
  }
}
