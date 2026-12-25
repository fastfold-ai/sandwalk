import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { useDesktopUpdate } from '@/hooks/useDesktopUpdate'
import { isLocalBackendUrl, normalizeBackendUrl } from '@/lib/backend-url'
import {
  hideDesktopWindow,
  isTauri,
  listenDesktopMenu,
  openDesktopWindow
} from '@/lib/desktop'
import { openDesktopRecent } from '@/lib/open-desktop-recent'
import { OPEN_REMOTE_EVENT, type OpenRemoteDetail } from '@/lib/open-remote'
import { persistRememberedApiKey } from '@/lib/remembered-auth'
import { resolveBackendApiKey } from '@/lib/resolve-backend-api-key'

/**
 * File → New Window (Remote) / Open Recent + Sandwalk → Check for Updates.
 * Remote opens a dialog; Open Recent opens directly when a key is remembered,
 * otherwise opens the dialog prefilled with that URL.
 * About Sandwalk opens the custom about window (handled in Rust).
 */
export function useDesktopWindowMenu(options?: {
  hideLauncherAfterOpen?: boolean
}) {
  const navigate = useNavigate()
  const { checkForUpdate } = useDesktopUpdate()
  const [remoteOpen, setRemoteOpen] = useState(false)
  const [remoteInitialUrl, setRemoteInitialUrl] = useState<string | null>(null)
  const [remoteInitialSshTarget, setRemoteInitialSshTarget] = useState<
    string | null
  >(null)
  const [remoteContinueSessionId, setRemoteContinueSessionId] = useState<
    string | null
  >(null)
  const hideLauncherRef = useRef(Boolean(options?.hideLauncherAfterOpen))
  hideLauncherRef.current = Boolean(options?.hideLauncherAfterOpen)

  // The "Run on" picker asks for the SSH dialog, optionally for one host.
  useEffect(() => {
    const onOpenRemote = (event: Event) => {
      const detail = (event as CustomEvent<OpenRemoteDetail>).detail
      setRemoteInitialUrl(null)
      setRemoteInitialSshTarget(detail?.sshTarget?.trim() || null)
      setRemoteContinueSessionId(detail?.continueSessionId || null)
      setRemoteOpen(true)
    }
    window.addEventListener(OPEN_REMOTE_EVENT, onOpenRemote)
    return () => window.removeEventListener(OPEN_REMOTE_EVENT, onOpenRemote)
  }, [])

  useEffect(() => {
    if (!isTauri()) return
    let cancelled = false
    let unlisten: (() => void) | undefined
    void listenDesktopMenu(payload => {
      if (cancelled) return
      if (payload.action === 'new-window-remote') {
        setRemoteContinueSessionId(null)
        setRemoteInitialSshTarget(null)
        setRemoteInitialUrl(null)
        setRemoteOpen(true)
        return
      }
      if (payload.action === 'check-updates') {
        // Check in place and open Settings. Do not add ?checkUpdates=1:
        // stripping that param with replace() looped history.replaceState
        // on the desktop hash router and crashed the window.
        void checkForUpdate()
        navigate('/dashboard/general')
        return
      }
      if (payload.action === 'open-recent' && payload.url) {
        void openDesktopRecent({
          url: payload.url,
          route: payload.route,
          title: payload.title,
          id: payload.snapshotId,
          hostname: payload.hostname,
          platform: payload.platform
        })
          .then(result => {
            if (!result.opened) {
              setRemoteInitialUrl(result.url)
              setRemoteOpen(true)
              return
            }
            if (
              hideLauncherRef.current &&
              !isLocalBackendUrl(result.url)
            ) {
              void hideDesktopWindow().catch(() => {
                // ignore
              })
            }
          })
          .catch(() => {
            const url = normalizeBackendUrl(payload.url!)
            setRemoteInitialUrl(url)
            setRemoteOpen(true)
          })
      }
    }).then(fn => {
      if (cancelled) fn()
      else unlisten = fn
    })
    return () => {
      cancelled = true
      unlisten?.()
    }
  }, [checkForUpdate, navigate])

  return {
    remoteOpen,
    setRemoteOpen,
    remoteInitialUrl,
    setRemoteInitialUrl,
    remoteInitialSshTarget,
    remoteContinueSessionId,
    /** Helper for tests / future callers that already have a URL+key. */
    openRemoteWithAuth: async (url: string, apiKey?: string) => {
      const normalized = normalizeBackendUrl(url)
      const key = (await resolveBackendApiKey(normalized, apiKey)) || ''
      if (key) persistRememberedApiKey(normalized, key)
      await openDesktopWindow({
        backendUrl: normalized,
        apiKey: key || null,
        focusExisting: true
      })
    }
  }
}
