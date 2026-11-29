// Toast de notificação e Modal acessível, no sistema visual do PUC Smart.
import { useEffect, type ReactNode } from 'react'
import { CheckCircle2, X, XCircle } from 'lucide-react'

export function Toast({ ok, text, onClose }: { ok: boolean; text: string; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, ok ? 4000 : 7000)
    return () => clearTimeout(t)
  }, [ok, text]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role={ok ? 'status' : 'alert'}
      className={`fixed bottom-5 right-5 z-50 flex max-w-sm items-start gap-2 rounded-xl border px-4 py-3 text-sm shadow-lg ${
        ok ? 'border-green-200 bg-green-50 text-green-800' : 'border-red-200 bg-red-50 text-red-800'}`}>
      {ok ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : <XCircle size={18} className="mt-0.5 shrink-0" />}
      <p className="flex-1">{text}</p>
      <button aria-label="Fechar notificação" onClick={onClose} className="opacity-60 hover:opacity-100"><X size={14} /></button>
    </div>
  )
}

export function Modal({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-40 grid place-items-center bg-ink/40 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-line bg-white shadow-xl">
        <div className="flex shrink-0 items-center gap-2 border-b border-line px-5 py-4">
          <h2 className="flex-1 font-semibold">{title}</h2>
          <button aria-label="Fechar" onClick={onClose} className="rounded-full p-1 text-muted hover:bg-surface"><X size={16} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
      </div>
    </div>
  )
}
