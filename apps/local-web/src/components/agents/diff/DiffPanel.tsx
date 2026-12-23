import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { useEffect, useState } from 'react'

import { EmptyState } from '@/components/ui/empty-state'
import { Tabs } from '@/components/ui/tabs'
import { parseUnifiedDiff } from '@/lib/coding-features'
import { cn } from '@/lib/utils'

const SCOPES = [
  { id: 'uncommitted', label: 'Uncommitted' },
  { id: 'branch', label: 'Changes' },
  { id: 'latest-turn', label: 'Latest turn' },
  { id: 'commits', label: 'Commits' }
]

export function DiffPanel({
  client,
  sessionId,
  onQuote
}: {
  client: LocalAgentClient
  sessionId: string
  onQuote?: (text: string) => void
}) {
  const [scope, setScope] = useState('uncommitted')
  const [diff, setDiff] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setError(null)
    client
      .gitDiff(sessionId, scope)
      .then(result => {
        if (!cancelled) setDiff(result.diff || '')
      })
      .catch(err => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load diff')
      })
    return () => {
      cancelled = true
    }
  }, [client, sessionId, scope])

  const files = parseUnifiedDiff(diff)

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Tabs value={scope} onChange={setScope} items={SCOPES} />
      {error ? <p className="px-3 py-2 text-xs text-destructive">{error}</p> : null}
      {!error && !diff.trim() ? (
        <EmptyState title="No changes" detail="Edits from this thread will show up here." />
      ) : (
        <div className="min-h-0 flex-1 overflow-auto font-mono text-[11px]">
          {scope === 'commits' ? (
            <pre className="whitespace-pre-wrap px-3 py-2">{diff}</pre>
          ) : (
            files.map(file => (
              <section key={file.path} className="border-b border-border/60">
                <header className="sticky top-0 bg-background/95 px-3 py-1 text-xs font-medium">
                  {file.path}
                </header>
                {file.lines.map((line, index) => (
                  <button
                    key={`${file.path}-${index}`}
                    type="button"
                    className={cn(
                      'block w-full px-3 text-left',
                      line.kind === 'add' && 'bg-emerald-500/10',
                      line.kind === 'del' && 'bg-red-500/10',
                      selected === `${file.path}:${index}` && 'ring-1 ring-ring'
                    )}
                    onClick={() => {
                      setSelected(`${file.path}:${index}`)
                      onQuote?.(`${file.path}: ${line.text}`)
                    }}
                  >
                    {line.kind === 'add' ? '+' : line.kind === 'del' ? '-' : ' '}
                    {line.text}
                  </button>
                ))}
              </section>
            ))
          )}
        </div>
      )}
    </div>
  )
}
