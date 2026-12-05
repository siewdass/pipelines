import { useEffect, useState } from 'react'
import { api } from '../services/api'

/**
 * Keeps the project token in localStorage in sync with the :id route parameter.
 * Returns whether the stored token belongs to the requested project, so queries
 * that depend on the project context can be gated until it is ready.
 */
export function useProjectToken(id?: string) {
  const [ready, setReady] = useState(() => !!id && localStorage.getItem('project-id') === id)

  useEffect(() => {
    if (!id) return
    if (localStorage.getItem('project-id') === id) {
      setReady(true)
      return
    }

    setReady(false)
    let cancelled = false
    api.get(`/project/${id}/token`)
      .then(({ data }) => {
        if (cancelled) return
        localStorage.setItem('project-token', data.token)
        localStorage.setItem('project-id', id)
        setReady(true)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [id])

  return ready
}
