'use client'

import { useEffect, useRef } from 'react'

const SESSION_KEY = 'pti_analytics_session'
const PAGE_VIEW_KEY = 'pti_analytics_page_view'
const PAGE_VIEW_DEDUPE_MS = 1500

function readSession(): { id: string; storage: Storage | null } {
  try {
    const storage = window.sessionStorage
    let id = storage.getItem(SESSION_KEY)
    if (!id) {
      id =
        typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID().replace(/-/g, '')
          : `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`
      storage.setItem(SESSION_KEY, id)
    }
    return { id, storage }
  } catch {
    return {
      id: `${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`,
      storage: null,
    }
  }
}

function send(payload: { type: 'page_view' | 'tab_view'; path: string; sessionId: string }) {
  void fetch('/api/analytics/track', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, referrer: document.referrer || undefined }),
    keepalive: true,
  }).catch(() => {})
}

export function AnalyticsTracker({ tab, enabled, ready }: { tab: string; enabled: boolean; ready: boolean }) {
  const lastTab = useRef<string | null>(null)

  useEffect(() => {
    if (!enabled || !ready) return
    // Respect Do Not Track and never record signed-in admins' own browsing.
    if (typeof navigator !== 'undefined' && navigator.doNotTrack === '1') return

    const { id: sessionId, storage } = readSession()

    if (lastTab.current === null) {
      const lastPageView = Number(storage?.getItem(PAGE_VIEW_KEY) ?? 0)
      const now = Date.now()
      // Guard against double-invoked effects in React strict mode.
      if (now - lastPageView > PAGE_VIEW_DEDUPE_MS) {
        storage?.setItem(PAGE_VIEW_KEY, String(now))
        send({ type: 'page_view', path: '/', sessionId })
      }
    }

    if (lastTab.current !== tab) {
      lastTab.current = tab
      send({ type: 'tab_view', path: tab, sessionId })
    }
  }, [enabled, ready, tab])

  return null
}
