import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { AgentSession } from '@sandwalk/agent-ui-core'
import { useEffect, useState } from 'react'

import { GitToolbar } from '@/components/agents/git/GitToolbar'
import { type CodingPanelTab,CodingRightPanel } from '@/components/agents/right-panel/CodingRightPanel'
import { Button } from '@/components/ui/button'
import { codingFeaturesEnabled } from '@/lib/coding-features'

export function CodingChrome({
  client,
  session
}: {
  client: LocalAgentClient
  session: AgentSession | null | undefined
}) {
  const [enabled, setEnabled] = useState(false)
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<CodingPanelTab>('diff')
  const [quote, setQuote] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    client
      .health()
      .then(health => {
        if (!cancelled) {
          setEnabled(
            codingFeaturesEnabled(
              health.capabilities as { codingFeatures?: boolean } | undefined
            )
          )
        }
      })
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [client])

  if (!enabled || !session || session.id.startsWith('draft')) return null

  return (
    <div className="border-b border-border/50">
      <div className="flex items-center gap-2 px-3 py-1">
        {!session.driver ? (
          <>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void client.bindCodingDriver(session.id, {
                  driver: 'codex',
                  runtimeMode: 'auto-accept-edits',
                  workspaceMode: 'local'
                })
              }}
            >
              Use Codex
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                void client.bindCodingDriver(session.id, {
                  driver: 'claude',
                  runtimeMode: 'auto-accept-edits',
                  workspaceMode: 'local'
                })
              }}
            >
              Use Claude
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                void client.bindCodingDriver(session.id, {
                  driver: 'codex',
                  runtimeMode: 'auto-accept-edits',
                  workspaceMode: 'worktree'
                })
              }}
            >
              New worktree
            </Button>
          </>
        ) : (
          <span className="text-xs text-muted-foreground">Agent: {session.driver}</span>
        )}
        <Button size="sm" variant="ghost" onClick={() => setOpen(value => !value)}>
          {open ? 'Hide review' : 'Review'}
        </Button>
      </div>
      {session.workspacePath || session.worktreePath ? (
        <GitToolbar
          client={client}
          session={session}
          onOpenDiff={() => {
            setTab('diff')
            setOpen(true)
          }}
        />
      ) : null}
      {quote ? (
        <p className="px-3 py-1 text-[11px] text-muted-foreground">Quoted: {quote}</p>
      ) : null}
      {open ? (
        <div className="h-72 border-t border-border/60">
          <CodingRightPanel
            client={client}
            sessionId={session.id}
            tab={tab}
            onTabChange={setTab}
            onQuote={setQuote}
          />
        </div>
      ) : null}
    </div>
  )
}
