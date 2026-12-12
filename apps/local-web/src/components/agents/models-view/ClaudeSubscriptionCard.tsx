import type { ClaudeAccount, LocalAgentClient } from '@sandwalk/agent-local-client'
import { Check, Loader, LogOut, Plus } from 'lucide-react'
import { useCallback, useContext, useEffect, useRef, useState } from 'react'

import { PlanLoginPrompt } from '@/components/agents/models-view/PlanLoginPrompt'
import { ProviderKeyContext, ProviderKeyRow } from '@/components/agents/models-view/ProviderKeyRow'
import { ProviderSummaryCard } from '@/components/agents/models-view/ProviderSummaryCard'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const POLL_MS = 1500
const POLL_LIMIT_MS = 3 * 60 * 1000

function planLabel(plan: string | null) {
  if (!plan) return null
  const known: Record<string, string> = {
    pro: 'Claude Pro',
    max: 'Claude Max',
    team: 'Claude Team',
    enterprise: 'Claude Enterprise',
    ultra: 'Claude Ultra'
  }
  return known[plan.toLowerCase()] || plan
}

/**
 * Sign in through Anthropic's Claude Code app. Sandwalk does not see the token.
 * Extra accounts are separate Claude Code profiles on this Mac.
 */
export function ClaudeSubscriptionCard({
  client,
  compact = false,
  layout = 'row',
  className
}: {
  client: LocalAgentClient
  compact?: boolean
  layout?: 'card' | 'row'
  className?: string
}) {
  const [installed, setInstalled] = useState(true)
  const [accounts, setAccounts] = useState<ClaudeAccount[]>([])
  const [phase, setPhase] = useState<'loading' | 'idle' | 'installing' | 'waiting'>('loading')
  const [detail, setDetail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const keys = useContext(ProviderKeyContext)
  const keyStatus = keys?.statusFor('anthropic')
  const cancelRef = useRef(false)
  const pollRef = useRef<number | null>(null)

  const refresh = useCallback(async () => {
    const next = await client.listClaudeAccounts()
    setInstalled(next.installed)
    setAccounts(next.accounts)
    return next
  }, [client])

  useEffect(() => {
    let cancelled = false
    void refresh()
      .catch(() => {
        // A failed status check leaves the row as Not set up. Sign-in reports its own error.
      })
      .finally(() => {
        if (!cancelled) setPhase(current => (current === 'loading' ? 'idle' : current))
      })
    return () => {
      cancelled = true
    }
  }, [refresh])

  const stopPolling = () => {
    if (pollRef.current != null) {
      window.clearTimeout(pollRef.current)
      pollRef.current = null
    }
  }

  const signIn = async (accountId: string) => {
    setError(null)
    cancelRef.current = false
    setPhase('installing')
    setDetail('Installing Claude Code…')
    let watchId = accountId
    try {
      const started = await client.startClaudeLogin(accountId)
      watchId = started.accountId
      if (cancelRef.current) {
        await client.cancelClaudeLogin()
        setPhase('idle')
        return
      }
      const nextPhase = started.phase === 'waiting' ? 'waiting' : 'installing'
      setPhase(nextPhase)
      setDetail(
        nextPhase === 'waiting'
          ? 'Waiting for the browser sign-in.'
          : 'Installing Claude Code…'
      )
    } catch (err) {
      setPhase('idle')
      setError(err instanceof Error ? err.message : 'Could not open Claude sign-in.')
      return
    }
    const startedAt = Date.now()
    const tick = async () => {
      if (cancelRef.current) return
      try {
        const next = await refresh()
        const target = next.accounts.find(account => account.id === watchId)
        if (target?.connected) {
          setPhase('idle')
          return
        }
        if (next.login?.phase === 'installing' || next.login?.phase === 'waiting') {
          setPhase(next.login.phase)
          setDetail(next.login.detail)
        }
        if (next.login?.phase === 'error') {
          setPhase('idle')
          setError(next.login.detail || 'Could not open Claude sign-in.')
          return
        }
      } catch {
        // Keep polling until the browser sign-in finishes.
      }
      if (Date.now() - startedAt > POLL_LIMIT_MS) {
        setPhase('idle')
        setError('Still waiting for Claude. Finish the browser page, then try again.')
        return
      }
      pollRef.current = window.setTimeout(() => void tick(), POLL_MS)
    }
    pollRef.current = window.setTimeout(() => void tick(), POLL_MS)
  }

  const cancel = () => {
    cancelRef.current = true
    stopPolling()
    setPhase('idle')
    setDetail(null)
    void client.cancelClaudeLogin().catch(() => {})
  }

  const disconnect = async (accountId: string) => {
    setError(null)
    setPhase('waiting')
    try {
      const next = await client.logoutClaude(accountId)
      setInstalled(next.installed)
      setAccounts(next.accounts)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disconnect Claude.')
    } finally {
      setPhase('idle')
    }
  }

  const busy = phase === 'waiting' || phase === 'installing'
  const connected = accounts.filter(account => account.connected)

  const panel = (
    <div
      className={cn(
        layout === 'row' ? 'space-y-3' : 'border-border/70 rounded-xl border',
        layout === 'row' ? '' : compact ? 'space-y-2 p-3' : 'space-y-3 p-4',
        className
      )}
    >
      <div className="flex items-start gap-3">
        <span className="bg-muted/50 grid size-9 shrink-0 place-items-center rounded-lg">
          <img src="/claude-color.svg" alt="" className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">Claude plan</p>
          <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
            Use the Claude plan you already pay for.
          </p>
        </div>
        {connected.length > 0 ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="size-3.5" />
            {connected.length === 1 ? 'Connected' : `${connected.length} accounts`}
          </span>
        ) : null}
      </div>

      {accounts
        .filter(account => account.connected)
        .map(account => (
          <div key={account.id} className="flex items-center gap-2">
            <p className="text-muted-foreground min-w-0 flex-1 truncate font-mono text-[11px]">
              {account.email || 'Signed in'}
              {planLabel(account.plan) ? ` · ${planLabel(account.plan)}` : ''}
            </p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => void disconnect(account.id)}
            >
              <LogOut className="size-3.5" />
              Disconnect
            </Button>
          </div>
        ))}

      {error ? <p className="text-destructive text-xs">{error}</p> : null}

      <div className="flex flex-wrap items-center gap-2">
        {phase === 'installing' || phase === 'waiting' ? (
          <>
            <Button type="button" size="sm" disabled>
              <Loader className="size-4 animate-spin" />
              {detail || (phase === 'installing' ? 'Installing Claude Code…' : 'Waiting for browser…')}
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={cancel}>
              Cancel
            </Button>
          </>
        ) : phase === 'loading' ? (
          <Button type="button" size="sm" disabled variant="outline">
            <Loader className="size-4 animate-spin" />
            Checking…
          </Button>
        ) : installed ? (
          <>
            {!accounts.some(account => account.id === 'default' && account.connected) ? (
              <Button type="button" size="sm" disabled={busy} onClick={() => void signIn('default')}>
                {busy ? <Loader className="size-4 animate-spin" /> : null}
                Sign in with Claude
              </Button>
            ) : null}
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void signIn('new')}
            >
              <Plus className="size-3.5" />
              Add another account
            </Button>
          </>
        ) : (
          <Button type="button" size="sm" disabled={busy} onClick={() => void signIn('default')}>
            {busy ? <Loader className="size-4 animate-spin" /> : null}
            Sign in with Claude
          </Button>
        )}
      </div>
    </div>
  )

  if (compact || layout === 'card') return panel

  const signingIn = phase === 'installing' || phase === 'waiting'
  const shown = connected[0]
  return (
    <ProviderSummaryCard
      title="Claude"
      icon={<img src="/claude-color.svg" alt="" className="size-4" />}
      email={shown?.email}
      plan={shown ? planLabel(shown.plan) || 'Claude plan' : null}
      checking={phase === 'loading'}
      account={connected.length > 0 ? 'connected' : 'unset'}
      apiKey={keyStatus || 'unset'}
      busyLabel={signingIn ? detail || 'Waiting for the browser sign-in.' : null}
      onAddAccount={() => void signIn(connected.length > 0 ? 'new' : 'default')}
      onAddKey={keys ? () => keys.open('anthropic') : undefined}
      limitation="Chats run through Claude Code. Sandwalk tools, MCP, and skills are not included. Fast lowers effort instead of using Claude's fast mode. Use an Anthropic API key when you need those."
    >
    <section>
      {connected.map(account => {
        const initial = (account.email || 'C').trim().charAt(0).toUpperCase()
        return (
          <div key={account.id} className="flex items-center gap-3 border-t px-3 py-2.5">
            <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium">
              {initial}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{account.email || 'Signed in'}</span>
              <span className="text-muted-foreground block text-xs">
                {planLabel(account.plan) || 'Claude plan'}
              </span>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="size-3.5" />
              Connected
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              disabled={busy}
              aria-label={`Disconnect ${account.email || 'account'}`}
              onClick={() => void disconnect(account.id)}
            >
              <LogOut className="size-3.5" />
            </Button>
          </div>
        )
      })}
      {error ? <p className="text-destructive border-t px-3 py-2 text-sm">{error}</p> : null}
      <PlanLoginPrompt
        phase={phase}
        detail={detail}
        idleLabel={connected.length > 0 ? 'Add another account' : 'Sign in with Claude'}
        onStart={() => void signIn(connected.length > 0 ? 'new' : 'default')}
        onCancel={cancel}
      />
      <ProviderKeyRow integrationKey="anthropic" label="Anthropic" />
    </section>
    </ProviderSummaryCard>
  )
}
