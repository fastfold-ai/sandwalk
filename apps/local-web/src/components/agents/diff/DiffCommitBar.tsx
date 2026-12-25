import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { ArrowUp, Check, ChevronDown, GitCommitHorizontal, Loader } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { cn } from '@/lib/utils'

type Action = 'commit' | 'commit-push' | 'push'

const ACTIONS: Array<{ id: Action; label: string }> = [
  { id: 'commit', label: 'Commit' },
  { id: 'commit-push', label: 'Commit and push' },
  { id: 'push', label: 'Push only' }
]

/**
 * Commit box under the Changes panel: a message, and one button that
 * commits, commits and pushes, or only pushes.
 */
export function DiffCommitBar({
  client,
  sessionId,
  branch,
  dirtyCount,
  onCommitted
}: {
  client: LocalAgentClient
  sessionId: string
  branch: string | null
  dirtyCount: number
  onCommitted: () => void
}) {
  const [message, setMessage] = useState('')
  const [action, setAction] = useState<Action>('commit')
  const [menuOpen, setMenuOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null)
  const [originUrl, setOriginUrl] = useState<string | null>(null)

  useEffect(() => {
    client
      .gitStatus(sessionId)
      .then(status => setOriginUrl(status.originUrl ?? null))
      .catch(() => setOriginUrl(null))
  }, [client, sessionId, dirtyCount])

  const createPull = async () => {
    const match = originUrl?.match(/github\.com[:/](.+?)\/(.+?)(?:\.git)?$/)
    if (!match || !branch) {
      setNote({ text: 'This folder has no GitHub origin.', error: true })
      return
    }
    setBusy(true)
    try {
      const pr = await client.createGitHubPull({
        owner: match[1],
        repo: match[2],
        title: message.trim() || `Update ${branch}`,
        head: branch,
        base: 'main',
        body: message.trim()
      })
      const url = typeof pr.html_url === 'string' ? pr.html_url : 'Pull request created.'
      setNote({ text: url, error: false })
    } catch (cause) {
      setNote({
        text: cause instanceof Error ? cause.message : 'Could not create the pull request.',
        error: true
      })
    } finally {
      setBusy(false)
    }
  }
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!menuOpen) return
    const close = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('mousedown', close)
    return () => window.removeEventListener('mousedown', close)
  }, [menuOpen])

  const needsMessage = action !== 'push'
  const canRun =
    !busy &&
    (action === 'push' || (dirtyCount > 0 && message.trim().length > 0))

  const run = async () => {
    if (!canRun) return
    setBusy(true)
    setNote(null)
    try {
      let sha = ''
      if (action !== 'push') {
        const result = await client.gitCommit(sessionId, message.trim())
        sha = result.sha.slice(0, 7)
        setMessage('')
      }
      if (action !== 'commit') {
        await client.gitPush(sessionId)
      }
      setNote({
        text:
          action === 'push'
            ? `Pushed ${branch ?? 'the branch'}.`
            : action === 'commit-push'
              ? `Committed ${sha} and pushed.`
              : `Committed ${sha}.`,
        error: false
      })
      onCommitted()
    } catch (cause) {
      setNote({
        text: cause instanceof Error ? cause.message : 'The commit failed.',
        error: true
      })
      onCommitted()
    } finally {
      setBusy(false)
    }
  }

  const label = ACTIONS.find(item => item.id === action)?.label ?? 'Commit'

  return (
    <div className="border-border/60 shrink-0 space-y-1.5 border-t p-2">
      {needsMessage ? (
        <textarea
          value={message}
          onChange={event => setMessage(event.target.value)}
          onKeyDown={event => {
            if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
              event.preventDefault()
              void run()
            }
          }}
          rows={2}
          placeholder={
            dirtyCount
              ? `Commit message for ${dirtyCount} changed ${dirtyCount === 1 ? 'file' : 'files'}`
              : 'Nothing to commit'
          }
          aria-label="Commit message"
          className="border-input bg-background placeholder:text-muted-foreground focus-visible:ring-ring/40 max-h-32 min-h-[3.25rem] w-full resize-none rounded-md border px-2 py-1.5 text-xs outline-none focus-visible:ring-2"
        />
      ) : null}
      <div className="flex items-center gap-2">
        <span
          className={cn(
            'min-w-0 flex-1 truncate text-[11px]',
            note?.error ? 'text-destructive' : 'text-muted-foreground'
          )}
          title={note?.text}
          role={note?.error ? 'alert' : undefined}
        >
          {note ? (
            <span className="inline-flex items-center gap-1">
              {note.error ? null : <Check className="size-3" />}
              {note.text}
            </span>
          ) : branch ? (
            <span className="inline-flex items-center gap-1">
              <GitCommitHorizontal className="size-3" />
              {branch}
            </span>
          ) : null}
        </span>
        <button
          type="button"
          disabled={busy || !originUrl}
          onClick={() => void createPull()}
          className="text-muted-foreground hover:text-foreground inline-flex h-7 items-center rounded-md px-2 text-xs disabled:opacity-40"
        >
          Create PR
        </button>
        <div ref={menuRef} className="relative flex">
          <button
            type="button"
            disabled={!canRun}
            onClick={() => void run()}
            className="bg-foreground text-background inline-flex h-7 items-center gap-1.5 rounded-l-md px-2.5 text-xs font-medium hover:opacity-90 disabled:opacity-40"
          >
            {busy ? (
              <Loader className="size-3 animate-spin" />
            ) : action === 'push' ? (
              <ArrowUp className="size-3" />
            ) : null}
            {label}
          </button>
          <button
            type="button"
            aria-label="Choose commit action"
            aria-expanded={menuOpen}
            disabled={busy}
            onClick={() => setMenuOpen(open => !open)}
            className="bg-foreground text-background border-background/30 inline-flex h-7 items-center rounded-r-md border-l px-1 hover:opacity-90 disabled:opacity-40"
          >
            <ChevronDown className="size-3" />
          </button>
          {menuOpen ? (
            <div
              role="menu"
              className="sandwalk-glass-menu border-border/70 bg-popover absolute right-0 bottom-8 z-30 w-44 rounded-lg border p-1 shadow-md"
            >
              {ACTIONS.map(item => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={action === item.id}
                  onClick={() => {
                    setAction(item.id)
                    setMenuOpen(false)
                  }}
                  className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs"
                >
                  <span className="flex-1">{item.label}</span>
                  {action === item.id ? <Check className="size-3" /> : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}
