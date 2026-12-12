import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { Check, ExternalLink, Plus } from 'lucide-react'
import { useCallback, useContext, useEffect, useState } from 'react'

import { ExternalAgentIcon } from '@/components/agents/ExternalAgentIcon'
import { ProviderSummaryCard, RowHint } from '@/components/agents/models-view/ProviderSummaryCard'
import { ProviderKeyContext, ProviderKeyRow } from '@/components/agents/models-view/ProviderKeyRow'
import { openInSystemBrowser } from '@/lib/desktop'

const PRIVACY_URL = 'https://opencode.ai/docs/zen/#privacy'

/**
 * Two different OpenCode products on one card.
 * Free models only run inside the OpenCode CLI. The API key is the paid
 * OpenAI-compatible endpoint, and it keeps Sandwalk tools.
 */
export function OpenCodeConnectCard({
  client,
  onChanged
}: {
  client: LocalAgentClient
  onChanged?: () => void | Promise<void>
}) {
  const keys = useContext(ProviderKeyContext)
  const [freeConnected, setFreeConnected] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    const next = await client.listOpenCodePlan().catch(() => null)
    const connected = Boolean(next?.accounts?.some(account => account.connected))
    setFreeConnected(connected)
    return connected
  }, [client])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const signIn = async () => {
    setError(null)
    setBusy(true)
    try {
      const start = client?.startOpenCodePlanLogin
      if (typeof start !== 'function') {
        setError('Reload Sandwalk, then turn on free models again.')
        return
      }
      await start.call(client)
      const connected = await refresh()
      if (connected) await onChanged?.()
      else setError('The OpenCode app is not installed.')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not turn on free models.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <ProviderSummaryCard
      title="OpenCode"
      badge="Free"
      icon={<ExternalAgentIcon kind="opencode" className="size-4" />}
      account={freeConnected ? 'connected' : 'unset'}
      apiKey="hidden"
      onAddAccount={() => void signIn()}
      onAddKey={keys ? () => keys.open('opencode') : undefined}
      limitation={
        <>
          Free models run through the OpenCode app, so Sandwalk tools are not included. The API key is the paid OpenAI-compatible API and keeps those tools. Pricing and data use:{' '}
          <a
            href={PRIVACY_URL}
            className="text-blue-600 inline-flex items-center gap-0.5 underline underline-offset-2 dark:text-blue-400"
            onClick={event => {
              event.preventDefault()
              void openInSystemBrowser(PRIVACY_URL)
            }}
          >
            opencode.ai
            <ExternalLink className="size-3" />
          </a>
        </>
      }
    >
      <section>
        {error ? <p className="text-destructive border-t px-3 py-2 text-sm">{error}</p> : null}
        <div className="flex items-center border-t">
          {!freeConnected ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void signIn()}
              className="hover:bg-muted/40 flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm disabled:opacity-40"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate">
                  {busy ? 'Checking…' : 'Sign in with OpenCode'}
                </span>
                <span className="text-muted-foreground block text-[11px]">Free</span>
              </span>
              <span className="text-muted-foreground grid size-8 shrink-0 place-items-center rounded-full border border-dashed">
                <Plus className="size-3.5" />
              </span>
            </button>
          ) : freeConnected ? (
            <div className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1">
                <span className="block truncate">Signed in with OpenCode</span>
                <span className="text-muted-foreground block text-[11px]">Free</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="size-3.5" />
                Connected
              </span>
            </div>
          ) : null}
          <RowHint label="Free OpenCode">
            No cost. Their hosts may keep what you send. Sandwalk tools are not included.
          </RowHint>
        </div>
        <ProviderKeyRow
          integrationKey="opencode"
          label="OpenCode Zen"
          title="OpenCode Zen Key"
          hint="Paid models use the OpenAI-compatible API. Sandwalk tools, MCP, and skills stay on."
        />
      </section>
    </ProviderSummaryCard>
  )
}
