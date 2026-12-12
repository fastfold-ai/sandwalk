import { Check, Copy, Loader, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { copyText } from '@/lib/clipboard'
import { openInSystemBrowser } from '@/lib/desktop'

/**
 * Shared sign-in row for cloud plans: install progress, browser wait, the
 * device code to confirm (when the provider uses one), and cancel.
 */
export function PlanLoginPrompt({
  phase,
  detail,
  code,
  url,
  idleLabel,
  onStart,
  onCancel
}: {
  phase: string
  detail?: string | null
  code?: string | null
  url?: string | null
  idleLabel: string
  onStart: () => void
  onCancel: () => void
}) {
  const [copied, setCopied] = useState(false)
  const openedUrl = useRef<string | null>(null)
  const active = phase === 'installing' || phase === 'waiting'

  // Open the provider's sign-in page once per attempt.
  useEffect(() => {
    if (!active) {
      openedUrl.current = null
      return
    }
    if (url && openedUrl.current !== url) {
      openedUrl.current = url
      void openInSystemBrowser(url)
    }
  }, [active, url])

  if (active) {
    return (
      <div className="border-t">
        <div className="flex w-full items-center gap-3 px-3 py-2.5 text-sm">
          <span className="text-muted-foreground grid size-8 place-items-center">
            <Loader className="size-3.5 animate-spin" />
          </span>
          <span className="text-muted-foreground min-w-0 flex-1 truncate">
            {detail || (phase === 'installing' ? 'Installing…' : 'Waiting for the browser sign-in.')}
          </span>
          {url ? (
            <button
              type="button"
              className="shrink-0 text-sm"
              onClick={() => void openInSystemBrowser(url)}
            >
              Open browser
            </button>
          ) : null}
          <button type="button" className="text-muted-foreground shrink-0 text-sm" onClick={onCancel}>
            Cancel
          </button>
        </div>
        {code ? (
          <div className="bg-muted/50 mx-3 mb-3 flex items-center justify-between gap-3 rounded-lg px-3 py-2">
            <span className="font-mono text-sm font-semibold tracking-wider">{code}</span>
            <button
              type="button"
              className="inline-flex shrink-0 items-center gap-1.5 text-xs"
              onClick={() => {
                void copyText(code).then(ok => {
                  if (!ok) return
                  setCopied(true)
                  window.setTimeout(() => setCopied(false), 1500)
                })
              }}
            >
              {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              {copied ? 'Copied' : 'Copy code'}
            </button>
          </div>
        ) : null}
      </div>
    )
  }
  return (
    <button
      type="button"
      onClick={onStart}
      className="hover:bg-muted/40 flex w-full items-center gap-3 border-t px-3 py-2.5 text-left text-sm"
    >
      <span className="text-muted-foreground grid size-8 place-items-center rounded-full border border-dashed">
        <Plus className="size-3.5" />
      </span>
      {idleLabel}
    </button>
  )
}
