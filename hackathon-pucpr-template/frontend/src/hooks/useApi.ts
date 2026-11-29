import { useCallback, useEffect, useRef, useState } from 'react'

/** Carrega dados de uma chamada da API com estados de loading/erro e `reload`. */
export function useApi<T>(fn: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const reqId = useRef(0)

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(fn, deps)

  const fetchNow = useCallback((clearData: boolean) => {
    const id = ++reqId.current
    if (clearData) setData(null)
    setLoading(true)
    setError(null)
    run()
      .then((res) => {
        if (reqId.current === id) setData(res)
      })
      .catch((e: Error) => {
        if (reqId.current === id) setError(e.message)
      })
      .finally(() => {
        if (reqId.current === id) setLoading(false)
      })
  }, [run])

  useEffect(() => {
    fetchNow(true)
  }, [fetchNow])

  const reload = useCallback(() => fetchNow(false), [fetchNow])
  return { data, error, loading, reload, setData }
}
