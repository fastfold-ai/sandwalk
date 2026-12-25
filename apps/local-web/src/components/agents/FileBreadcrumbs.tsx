import { ChevronRight } from 'lucide-react'

import { breadcrumbParts } from '@/components/agents/repository-file-tree'

export function FileBreadcrumbs({
  repositoryName,
  path
}: {
  repositoryName: string | null
  path: string | null
}) {
  const parts = breadcrumbParts(repositoryName, path)
  if (parts.length === 0) return null
  return (
    <nav
      aria-label="File path"
      className="text-muted-foreground flex min-w-0 flex-1 items-center gap-1 overflow-hidden text-xs"
    >
      {parts.map((part, index) => (
        <span key={`${part}-${index}`} className="flex min-w-0 items-center gap-1">
          {index > 0 ? <ChevronRight className="size-3 shrink-0" /> : null}
          <span
            className={
              index === parts.length - 1
                ? 'text-foreground truncate'
                : 'truncate'
            }
          >
            {part}
          </span>
        </span>
      ))}
    </nav>
  )
}
