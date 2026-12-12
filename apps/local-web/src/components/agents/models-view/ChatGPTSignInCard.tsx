import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { ChatGPTAuthStatus } from '@sandwalk/agent-ui-core'
import { Check, Loader, LogOut, Plus } from 'lucide-react'
import { useContext } from 'react'

import { PlanLoginPrompt } from '@/components/agents/models-view/PlanLoginPrompt'
import { ProviderKeyContext, ProviderKeyRow } from '@/components/agents/models-view/ProviderKeyRow'
import { ProviderSummaryCard } from '@/components/agents/models-view/ProviderSummaryCard'
import { Button } from '@/components/ui/button'
import { useChatGPTAuth } from '@/hooks/useChatGPTAuth'
import { cn } from '@/lib/utils'

function chatgptPlanLabel(plan: string | null | undefined) {
  if (!plan) return null
  const known: Record<string, string> = {
    plus: 'ChatGPT Plus',
    pro: 'ChatGPT Pro',
    team: 'ChatGPT Team',
    business: 'ChatGPT Business',
    enterprise: 'ChatGPT Enterprise',
    edu: 'ChatGPT Edu',
    go: 'ChatGPT Go',
    free: 'ChatGPT Free'
  }
  return known[plan.toLowerCase()] || plan
}

/**
 * "Continue with ChatGPT" per OpenAI's Sign in with ChatGPT guidelines.
 * Uses the user's Plus/Pro plan for OpenAI models — no API key.
 */
export function ChatGPTSignInCard({
  client,
  compact = false,
  layout = 'row',
  className,
  onConnected,
  onDisconnected
}: {
  client: LocalAgentClient
  /** Tighter layout for the onboarding step. */
  compact?: boolean
  /** Row matches the API-key tiles. The actions open in a dialog. */
  layout?: 'card' | 'row'
  className?: string
  onConnected?: (status: ChatGPTAuthStatus) => void | Promise<void>
  onDisconnected?: () => void | Promise<void>
}) {
  const auth = useChatGPTAuth(client, { onConnected })
  const keys = useContext(ProviderKeyContext)
  const keyStatus = keys?.statusFor('openai')
  const busy = auth.phase === 'waiting' || auth.phase === 'installing' || auth.phase === 'disconnecting'

  const panel = (
    <div
      className={cn(
        layout === 'row' ? 'space-y-3' : 'border-border/70 rounded-xl border',
        layout === 'row' ? '' : compact ? 'space-y-2 p-3' : 'space-y-3 p-4',
        className
      )}
      data-testid="chatgpt-signin-card"
    >
      <div className="flex items-start gap-3">
        <span className="bg-muted/50 grid size-9 shrink-0 place-items-center rounded-lg">
          <img src="/openai.svg" alt="" className="size-5 dark:invert" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">ChatGPT plan</p>
          <p className="text-muted-foreground mt-0.5 text-xs leading-relaxed">
            Use the ChatGPT plan you already pay for.
          </p>
        </div>
        {auth.status.connected ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="size-3.5" />
            Connected
          </span>
        ) : null}
      </div>

      {(auth.status.accounts?.length
        ? auth.status.accounts
        : auth.status.connected
          ? [
              {
                id: 'active',
                email: auth.status.email,
                active: true,
                planUsage: auth.status.planUsage
              }
            ]
          : []
      ).map(account => (
        <div key={account.id} className="flex items-center gap-2">
          <p className="text-muted-foreground min-w-0 flex-1 truncate font-mono text-[11px]">
            {account.email || 'Signed in'}
            {account.active ? '' : ' · saved'}
          </p>
          {account.active || account.id === 'active' ? null : (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy}
              onClick={() => {
                void client.activateChatGPTAccount(account.id).then(next => {
                  void auth.refresh().then(() => onConnected?.(next))
                })
              }}
            >
              Use
            </Button>
          )}
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-2">
        {auth.phase === 'loading' ? (
          // Do not flash "Continue with ChatGPT" before we know the real state.
          <Button type="button" size="sm" disabled variant="outline">
            <Loader className="size-4 animate-spin" />
            Checking…
          </Button>
        ) : auth.status.connected ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => {
                void auth.disconnect().then(() => onDisconnected?.())
              }}
            >
              {auth.phase === 'disconnecting' ? (
                <Loader className="size-4 animate-spin" />
              ) : (
                <LogOut className="size-4" />
              )}
              Disconnect
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy}
              onClick={() => void auth.signIn(true)}
            >
              <Plus className="size-3.5" />
              Add another account
            </Button>
          </>
        ) : auth.phase === 'installing' || auth.phase === 'waiting' ? (
          <>
            <Button type="button" size="sm" disabled>
              <Loader className="size-4 animate-spin" />
              {auth.status.loginDetail ||
                (auth.phase === 'installing' ? 'Installing Codex…' : 'Waiting for browser…')}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => auth.cancel()}
            >
              Cancel
            </Button>
          </>
        ) : (
          <Button
            type="button"
            size="sm"
            onClick={() => void auth.signIn()}
            className="gap-2"
          >
            <img src="/openai.svg" alt="" className="size-4 invert dark:invert-0" />
            Continue with ChatGPT
          </Button>
        )}
      </div>

      {auth.error ? <p className="text-destructive text-xs">{auth.error}</p> : null}
    </div>
  )

  if (compact || layout === 'card') return panel

  const chatgptAccounts = auth.status.accounts?.length
    ? auth.status.accounts
    : auth.status.connected
      ? [{ id: 'active', email: auth.status.email, active: true, planUsage: auth.status.planUsage, plan: null }]
      : []
  const signingIn = auth.phase === 'installing' || auth.phase === 'waiting'
  const shown = chatgptAccounts.find(account => account.active) || chatgptAccounts[0]
  return (
    <ProviderSummaryCard
      title="ChatGPT"
      icon={<img src="/openai.svg" alt="" className="size-4 dark:invert" />}
      email={shown?.email}
      plan={shown ? chatgptPlanLabel(shown.plan) || 'ChatGPT plan' : null}
      checking={auth.phase === 'loading'}
      account={chatgptAccounts.length > 0 ? 'connected' : 'unset'}
      apiKey={keyStatus || 'unset'}
      busyLabel={signingIn ? auth.status.loginDetail || 'Waiting for the browser sign-in.' : null}
      onAddAccount={() => void auth.signIn(chatgptAccounts.length > 0)}
      onAddKey={keys ? () => keys.open('openai') : undefined}
    >
    <section>
      {chatgptAccounts.map(account => {
        const initial = (account.email || 'C').trim().charAt(0).toUpperCase()
        return (
          <div key={account.id} className="flex items-center gap-3 border-t px-3 py-2.5">
            <span className="bg-muted text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full text-xs font-medium">
              {initial}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{account.email || 'Signed in'}</span>
              <span className="text-muted-foreground block text-xs">
                {chatgptPlanLabel(account.plan) || 'ChatGPT plan'}
              </span>
            </span>
            {account.active || account.id === 'active' ? (
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="size-3.5" />
                Connected
              </span>
            ) : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={() => {
                  void client.activateChatGPTAccount(account.id).then(next => {
                    void auth.refresh().then(() => onConnected?.(next))
                  })
                }}
              >
                Use
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              disabled={busy}
              aria-label={`Disconnect ${account.email || 'account'}`}
              onClick={() => {
                if (account.id === 'active' || account.active) {
                  void auth.disconnect().then(() => onDisconnected?.())
                } else {
                  void client.removeChatGPTAccount(account.id).then(() => auth.refresh())
                }
              }}
            >
              <LogOut className="size-3.5" />
            </Button>
          </div>
        )
      })}
      {auth.error ? <p className="text-destructive border-t px-3 py-2 text-sm">{auth.error}</p> : null}
      <PlanLoginPrompt
        phase={auth.phase}
        detail={auth.status.loginDetail}
        idleLabel={chatgptAccounts.length > 0 ? 'Add another account' : 'Sign in with ChatGPT'}
        onStart={() => void auth.signIn(chatgptAccounts.length > 0)}
        onCancel={() => auth.cancel()}
      />
      <ProviderKeyRow integrationKey="openai" label="OpenAI" />
    </section>
    </ProviderSummaryCard>
  )
}
