import { Info } from 'lucide-react'

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger
} from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'

export type WorkProfile = 'coding' | 'science'

export function workProfileFromSettings(
  value: string | null | undefined
): WorkProfile {
  return value === 'science' ? 'science' : 'coding'
}

const HELP =
  'Coding is the default. Science changes the answer style for research. The agent still handles any request.'

export function WorkProfileControl({
  value,
  disabled,
  onChange
}: {
  value: WorkProfile
  disabled?: boolean
  onChange: (next: WorkProfile) => void
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">Work profile</h3>
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'coding' as const, label: 'Coding' },
            { id: 'science' as const, label: 'Science' }
          ] as const
        ).map(option => (
          <button
            key={option.id}
            type="button"
            disabled={disabled}
            aria-pressed={value === option.id}
            onClick={() => onChange(option.id)}
            className={cn(
              'border-border hover:bg-muted rounded-md border px-3 py-1.5 text-sm disabled:opacity-50',
              value === option.id && 'border-foreground bg-muted font-medium'
            )}
          >
            {option.label}
          </button>
        ))}
        <TooltipProvider delayDuration={150}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label="About work profile"
                className="text-muted-foreground hover:text-foreground inline-flex size-5 items-center justify-center rounded-md"
              >
                <Info className="size-3.5" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-[16rem] leading-relaxed">
              {HELP}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
    </section>
  )
}
