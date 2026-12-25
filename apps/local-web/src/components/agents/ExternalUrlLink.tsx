import { type ReactNode,useState } from 'react'

import { isLoopbackUrl, requestOpenInBrowserPanel } from '@/lib/browser-panel'
import { openInSystemBrowser } from '@/lib/desktop'
import { faviconCandidatesForUrl } from '@/lib/favicon'
import { cn } from '@/lib/utils'

/**
 * Inline external link with site favicon. Opens in the system browser,
 * except a link to this computer (a dev server), which the chat's browser
 * panel takes when it can. Cmd/Ctrl-click always uses the system browser.
 */
export function ExternalUrlLink({
  href,
  children,
  className
}: {
  href: string
  children?: ReactNode
  className?: string
}) {
  const candidates = faviconCandidatesForUrl(href)
  const [faviconIndex, setFaviconIndex] = useState(0)
  const showFavicon =
    candidates.length > 0 && faviconIndex < candidates.length

  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={cn(
        'text-blue-600 inline items-baseline break-all hover:underline dark:text-blue-400',
        className
      )}
      onClick={event => {
        event.preventDefault()
        if (
          isLoopbackUrl(href) &&
          !event.metaKey &&
          !event.ctrlKey &&
          requestOpenInBrowserPanel(event.currentTarget, href)
        ) {
          return
        }
        void openInSystemBrowser(href)
      }}
    >
      {showFavicon ? (
        <img
          key={candidates[faviconIndex]}
          src={candidates[faviconIndex]}
          alt=""
          className="mr-1 inline-block size-3.5 shrink-0 rounded-sm align-text-bottom"
          onError={() => setFaviconIndex(prev => prev + 1)}
        />
      ) : null}
      {children ?? href}
    </a>
  )
}
