import { Check, KeyRound } from 'lucide-react'
import { type ReactNode, createContext, useContext } from 'react'

import { RowHint } from '@/components/agents/models-view/ProviderSummaryCard'

export type ProviderKeyState = 'connected' | 'unreachable' | 'expired' | 'unset'

/** Lets a provider card open the API key dialog that the Models page owns. */
export const ProviderKeyContext = createContext<{
  statusFor: (integrationKey: string) => ProviderKeyState | null
  open: (integrationKey: string) => void
} | null>(null)

/** Providers whose API key lives inside their plan card instead of the key grid. */
export const PROVIDERS_WITH_PLAN_CARD = ['openai', 'anthropic', 'xai', 'google', 'opencode'] as const

/** "Add OpenAI API key" row at the bottom of a provider card. */
export function ProviderKeyRow({
  integrationKey,
  label,
  title,
  hint
}: {
  integrationKey: string
  label: string
  /** Full row name. Defaults to “{label} API key”. */
  title?: string
  hint?: ReactNode
}) {
  const keys = useContext(ProviderKeyContext)
  const status = keys?.statusFor(integrationKey)
  // No row during onboarding, or when the server does not offer this provider.
  if (!keys || !status) return null
  return (
    <div className="flex items-center border-t">
      <button
        type="button"
        onClick={() => keys.open(integrationKey)}
        className="hover:bg-muted/40 flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-sm"
      >
        <span className="text-muted-foreground grid size-8 place-items-center">
          <KeyRound className="size-3.5" />
        </span>
        <span className="min-w-0 flex-1 truncate">
          {status === 'unset'
            ? `Add ${title || `${label} API key`}`
            : title || `${label} API key`}
        </span>
        {status === 'connected' ? (
          <span className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
            <Check className="size-3.5" />
            Connected
          </span>
        ) : status === 'expired' ? (
          <span className="shrink-0 text-xs font-medium text-amber-700 dark:text-amber-400">
            Key expired
          </span>
        ) : status === 'unreachable' ? (
          <span className="shrink-0 text-xs font-medium text-amber-700 dark:text-amber-400">
            Unreachable
          </span>
        ) : null}
      </button>
      {hint ? <RowHint label={`${label} API key`}>{hint}</RowHint> : null}
    </div>
  )
}
