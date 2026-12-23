import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

export function Tabs({
  value,
  onChange,
  items
}: {
  value: string
  onChange: (value: string) => void
  items: Array<{ id: string; label: ReactNode }>
}) {
  return (
    <div className="flex items-center gap-1 border-b border-border/70 px-2 py-1" role="tablist">
      {items.map(item => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={value === item.id}
          className={cn(
            'rounded-md px-2 py-1 text-xs',
            value === item.id ? 'bg-muted text-foreground' : 'text-muted-foreground hover:bg-muted/60'
          )}
          onClick={() => onChange(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  )
}
