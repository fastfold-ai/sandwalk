import { Check, ChevronRight, Info, KeyRound, Plus } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type ProviderLinkState = 'connected' | 'unreachable' | 'expired' | 'unset' | 'hidden'

/**
 * One provider card. Taller so a signed-in email and plan fit on the row,
 * with a plus to add an account and a key to add an API key.
 */
export function ProviderSummaryCard({
  title,
  icon,
  badge,
  email,
  plan,
  account = 'hidden',
  apiKey = 'hidden',
  checking = false,
  busyLabel,
  onAddAccount,
  onAddKey,
  /** Shown on an info icon. Set for plans whose chats go through a CLI. */
  limitation,
  children
}: {
  title: string
  icon: ReactNode
  badge?: string
  email?: string | null
  plan?: string | null
  account?: ProviderLinkState
  apiKey?: ProviderLinkState
  checking?: boolean
  /** Set while an install or browser sign-in is in progress. */
  busyLabel?: string | null
  /** Starts plan sign-in. Hidden when omitted. */
  onAddAccount?: () => void
  /** Opens the API key. Hidden when omitted. */
  onAddKey?: () => void
  limitation?: ReactNode
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const wasBusy = useRef(false)
  const busy = Boolean(busyLabel)

  useEffect(() => {
    if (busy && !wasBusy.current) setOpen(true)
    wasBusy.current = busy
  }, [busy])

  return (
    <section
      className={cn(
        'overflow-hidden rounded-xl border transition-colors hover:bg-muted/40',
        open && 'bg-muted/20'
      )}
    >
      <div className="flex h-[4.75rem] items-center gap-2 px-2.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen(current => !current)}
          className="-ml-1 flex h-full min-w-0 flex-1 items-center gap-3 rounded-lg px-1 text-left"
        >
          <span className="bg-muted/60 grid size-8 shrink-0 place-items-center rounded-full">
            {icon}
          </span>
          <span className="min-w-0 flex-1 leading-4">
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className="truncate text-sm font-medium leading-5">{title}</span>
              {badge ? (
                <span className="text-muted-foreground shrink-0 text-[11px]">{badge}</span>
              ) : null}
            </span>
            {checking ? (
              <span className="text-muted-foreground block text-xs">Checking…</span>
            ) : busy ? (
              <span className="text-muted-foreground block truncate text-xs">{busyLabel}</span>
            ) : email || plan ? (
              <span className="flex min-w-0 items-baseline gap-1.5 text-xs">
                {email ? <span className="truncate">{email}</span> : null}
                {plan ? (
                  <span className="text-muted-foreground shrink-0 text-[11px]">{plan}</span>
                ) : null}
              </span>
            ) : account === 'expired' || apiKey === 'expired' ? (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Key expired
              </span>
            ) : account === 'connected' || apiKey === 'connected' ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
                <Check className="size-3.5 shrink-0" />
                Connected
              </span>
            ) : account === 'unreachable' || apiKey === 'unreachable' ? (
              <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                Unreachable
              </span>
            ) : (
              <span className="text-muted-foreground block text-xs">Not set up</span>
            )}
          </span>
        </button>
        <span className="flex shrink-0 items-center">
          {onAddAccount ? (
            <button
              type="button"
              aria-label={`Add ${title} account`}
              title="Add account"
              onClick={onAddAccount}
              className="text-muted-foreground hover:bg-muted hover:text-foreground grid size-7 place-items-center rounded-md"
            >
              <Plus className="size-3.5" />
            </button>
          ) : null}
          {onAddKey ? (
            <button
              type="button"
              aria-label={`Add ${title} API key`}
              title="Add API key"
              onClick={onAddKey}
              className="text-muted-foreground hover:bg-muted hover:text-foreground grid size-7 place-items-center rounded-md"
            >
              <KeyRound className="size-3.5" />
            </button>
          ) : null}
          {limitation ? <LimitationTip text={limitation} /> : null}
          <button
            type="button"
            aria-label={open ? `Collapse ${title}` : `Expand ${title}`}
            aria-expanded={open}
            onClick={() => setOpen(current => !current)}
            className="text-muted-foreground hover:bg-muted hover:text-foreground grid size-7 place-items-center rounded-md"
          >
            <ChevronRight className={cn('size-4 transition-transform', open && 'rotate-90')} />
          </button>
        </span>
      </div>
      {open ? <div className="border-t">{children}</div> : null}
    </section>
  )
}

export function RowHint({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className="text-muted-foreground hover:bg-muted hover:text-foreground grid size-7 shrink-0 place-items-center rounded-md"
          >
            <Info className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-64 text-left leading-snug">
          {children}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

function LimitationTip({ text }: { text: ReactNode }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            aria-label="Plan limits"
            className="text-muted-foreground hover:bg-muted hover:text-foreground grid size-7 place-items-center rounded-md"
          >
            <Info className="size-3.5" />
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-64 text-left leading-snug">
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
