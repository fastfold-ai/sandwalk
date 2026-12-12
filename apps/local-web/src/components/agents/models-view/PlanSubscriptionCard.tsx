import type { ClaudeAccountsResponse } from '@sandwalk/agent-local-client'
import { Check, LogOut } from 'lucide-react'
import { type ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react'

import { PlanLoginPrompt } from '@/components/agents/models-view/PlanLoginPrompt'
import { ProviderKeyContext, ProviderKeyRow } from '@/components/agents/models-view/ProviderKeyRow'
import { ProviderSummaryCard } from '@/components/agents/models-view/ProviderSummaryCard'
import { Button } from '@/components/ui/button'
import { subscriptionProviderLabel } from '@/lib/composer-models'

const POLL_MS = 1500
const POLL_LIMIT_MS = 10 * 60 * 1000

export type PlanSubscriptionApi = {
  list: () => Promise<ClaudeAccountsResponse>
  start: (extra?: {
    mode?: string
    project?: string
    location?: string
  }) => Promise<{ phase?: string }>
  cancel: () => Promise<unknown>
  logout: () => Promise<ClaudeAccountsResponse>
}

/**
 * One provider card for a plan that signs in through the provider's own CLI.
 * Shows the account, install and sign-in progress, and an optional API key row.
 */
export function PlanSubscriptionCard({
  name,
  provider,
  icon,
  cliName,
  api,
  apiKey,
  allowAnother = true,
  limitation,
  renderSignIn,
  onChanged
}: {
  /** Shown in the header and on the sign-in row, e.g. "Cursor". */
  name: string
  /** Models provider id, e.g. "cursor-plan". Names the plan under the email. */
  provider: string
  icon: ReactNode
  /** Named while it installs, e.g. "the Cursor CLI". */
  cliName: string
  api: PlanSubscriptionApi
  /** Integration key and label for the API key row, when the provider has one. */
  apiKey?: { integrationKey: string; label: string; hint?: ReactNode }
  /** False when the CLI holds one login, so a connected card has no second sign-in. */
  allowAnother?: boolean
  /** Shown on the info icon when chats go through this provider's CLI. */
  limitation?: string
  /** Replaces the plain sign-in row. Google uses this for Personal vs Enterprise. */
  renderSignIn?: (actions: {
    busy: boolean
    phase: string
    detail: string | null
    code?: string | null
    url?: string | null
    start: (extra?: { mode?: string; project?: string; location?: string }) => void
    cancel: () => void
  }) => ReactNode
  /** Called after an account connects or disconnects, to reload the model list. */
  onChanged?: () => void | Promise<void>
}) {
  const [accounts, setAccounts] = useState<ClaudeAccountsResponse['accounts']>([])
  const [phase, setPhase] = useState<'loading' | 'idle' | 'installing' | 'waiting'>('loading')
  const [login, setLogin] = useState<ClaudeAccountsResponse['login'] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cancelRef = useRef(false)
  const pollRef = useRef<number | null>(null)
  const apiRef = useRef(api)
  apiRef.current = api
  const onChangedRef = useRef(onChanged)
  onChangedRef.current = onChanged

  const refresh = useCallback(async () => {
    const next = await apiRef.current.list()
    setAccounts((next.accounts || []).filter(account => account.connected))
    return next
  }, [])

  const stopPolling = useCallback(() => {
    if (pollRef.current != null) {
      window.clearTimeout(pollRef.current)
      pollRef.current = null
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    void refresh()
      .catch(() => {
        if (!cancelled) setAccounts([])
      })
      .finally(() => {
        if (!cancelled) setPhase(current => (current === 'loading' ? 'idle' : current))
      })
    return () => {
      cancelled = true
      stopPolling()
    }
  }, [refresh, stopPolling])

  const signIn = async (extra?: { mode?: string; project?: string; location?: string }) => {
    setError(null)
    cancelRef.current = false
    setPhase('installing')
    setLogin({ phase: 'installing', detail: `Installing ${cliName}…` })
    try {
      const started = await apiRef.current.start(extra)
      if (cancelRef.current) {
        await apiRef.current.cancel()
        setPhase('idle')
        return
      }
      const nextPhase = started.phase === 'waiting' ? 'waiting' : 'installing'
      setPhase(nextPhase)
      setLogin({
        phase: nextPhase,
        detail:
          nextPhase === 'waiting'
            ? 'Waiting for the browser sign-in.'
            : `Installing ${cliName}…`
      })
    } catch (err) {
      setPhase('idle')
      setError(err instanceof Error ? err.message : `Could not open ${name} sign-in.`)
      return
    }
    const startedAt = Date.now()
    const tick = async () => {
      if (cancelRef.current) return
      try {
        const next = await refresh()
        if ((next.accounts || []).some(account => account.connected)) {
          setPhase('idle')
          await onChangedRef.current?.()
          return
        }
        if (next.login?.phase === 'installing' || next.login?.phase === 'waiting') {
          setPhase(next.login.phase)
          setLogin(next.login)
        }
        if (next.login?.phase === 'error') {
          setPhase('idle')
          setError(next.login.detail || `Could not open ${name} sign-in.`)
          return
        }
      } catch {
        // Keep polling until the browser sign-in finishes.
      }
      if (Date.now() - startedAt > POLL_LIMIT_MS) {
        setPhase('idle')
        setError('Sign-in timed out. Try again.')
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
    setLogin(null)
    void apiRef.current.cancel().catch(() => {})
  }

  const disconnect = async () => {
    setError(null)
    try {
      const next = await apiRef.current.logout()
      setAccounts((next.accounts || []).filter(account => account.connected))
      await onChangedRef.current?.()
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not disconnect ${name}.`)
    }
  }

  const busy = phase === 'waiting' || phase === 'installing'
  const keys = useContext(ProviderKeyContext)
  const keyStatus = keys?.statusFor(apiKey?.integrationKey || '')
  const shown = accounts[0]

  return (
    <ProviderSummaryCard
      title={name}
      icon={icon}
      email={shown?.email}
      plan={
        shown?.plan
          ? subscriptionProviderLabel(provider, shown.plan) || `${name} plan`
          : null
      }
      checking={phase === 'loading'}
      account={accounts.length > 0 ? 'connected' : 'unset'}
      apiKey={apiKey ? keyStatus || 'unset' : 'hidden'}
      busyLabel={busy ? login?.detail || 'Waiting for the browser sign-in.' : null}
      onAddAccount={allowAnother || accounts.length === 0 ? () => void signIn() : undefined}
      onAddKey={
        apiKey && keys
          ? () => keys.open(apiKey.integrationKey)
          : undefined
      }
      limitation={limitation}
    >
    <section>
      {accounts.map(account => (
        <div key={account.id} className="flex items-center gap-3 border-t px-3 py-2.5">
          <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium">
            {(account.email || name).trim().charAt(0).toUpperCase()}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm">{account.email || 'Signed in'}</span>
            <span className="text-muted-foreground block text-xs">
              {subscriptionProviderLabel(provider, account.plan) || `${name} plan`}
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
            aria-label={`Disconnect ${name}`}
            onClick={() => void disconnect()}
          >
            <LogOut className="size-3.5" />
          </Button>
        </div>
      ))}
      {error ? <p className="text-destructive border-t px-3 py-2 text-sm">{error}</p> : null}
      {allowAnother || accounts.length === 0 || busy ? (
        renderSignIn ? (
          renderSignIn({
            busy,
            phase,
            detail: login?.detail ?? null,
            code: login?.code,
            url: login?.url,
            start: extra => void signIn(extra),
            cancel
          })
        ) : (
          <PlanLoginPrompt
            phase={phase}
            detail={login?.detail}
            code={login?.code}
            url={login?.url}
            idleLabel={accounts.length > 0 ? 'Add another account' : `Sign in with ${name}`}
            onStart={() => void signIn()}
            onCancel={cancel}
          />
        )
      ) : null}
      {apiKey ? (
        <ProviderKeyRow
          integrationKey={apiKey.integrationKey}
          label={apiKey.label}
          hint={apiKey.hint}
        />
      ) : null}
    </section>
    </ProviderSummaryCard>
  )
}
