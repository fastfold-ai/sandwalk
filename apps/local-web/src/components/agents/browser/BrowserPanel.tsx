import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { Site } from '@sandwalk/agent-ui-core'
import {
  ArrowLeft,
  ArrowRight,
  ExternalLink,
  Globe2,
  LayoutTemplate,
  RefreshCw,
  Server,
  X
} from 'lucide-react'
import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState
} from 'react'

import { SitePreviewPanel } from '@/components/agents/SitePreviewPanel'
import { Input } from '@/components/ui/input'
import { isLocalBackendUrl, readStoredBackendUrl } from '@/lib/backend-url'
import {
  type BrowserPage,
  browserPageFor,
  browserRequestFor,
  browserUrlLabel,
  normalizeBrowserUrl,
  useBrowserPanel
} from '@/lib/browser-panel'
import { openInSystemBrowser } from '@/lib/desktop'
import {
  nativeBrowserAvailable,
  type NativeBrowserEvent} from '@/lib/desktop-browser-panel'
import { cn } from '@/lib/utils'

import { NativeWebview, type NativeWebviewHandle } from './NativeWebview'

type PreviewServer = { port: number; pid: number; url: string; command: string }

/** Pages in the web fallback are framed; many public sites refuse that. */
const FRAME_SANDBOX = 'allow-forms allow-modals allow-popups allow-same-origin allow-scripts'

const SERVER_POLL_MS = 4000
const LOADING_LIMIT_MS = 20_000

/**
 * The browser of one chat: any web address, the dev servers running on this
 * computer, and the sites this chat built. Sites are one kind of page here,
 * not the purpose of the panel.
 */
export function BrowserPanel({
  client,
  sessionId,
  workspaceVersion = 0,
  runActive = false,
  siteId = null,
  onClose
}: {
  client: LocalAgentClient
  sessionId: string
  workspaceVersion?: number
  runActive?: boolean
  /** A site the user asked to see, for example from the Sites page. */
  siteId?: string | null
  onClose?: () => void
}) {
  const page = useBrowserPanel(state => browserPageFor(state.pages, sessionId))
  const request = useBrowserPanel(state =>
    browserRequestFor(state.requests, sessionId)
  )
  const showPage = useBrowserPanel(state => state.show)
  const follow = useBrowserPanel(state => state.follow)
  const reload = useBrowserPanel(state => state.reload)
  const native = nativeBrowserAvailable()
  // Port numbers only mean something when the server is on this computer.
  const localBackend = isLocalBackendUrl(readStoredBackendUrl())

  const [servers, setServers] = useState<PreviewServer[]>([])
  const [sites, setSites] = useState<Site[]>([])
  const [address, setAddress] = useState(page.kind === 'url' ? page.url : '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const webview = useRef<NativeWebviewHandle | null>(null)

  const show = useCallback(
    (next: BrowserPage) => showPage(sessionId, next),
    [sessionId, showPage]
  )

  // Every new page, whether picked here or sent by a link in the chat,
  // resets the address bar and the status of the last one.
  const pageKey = page.kind === 'site' ? page.siteId : page.kind
  useEffect(() => {
    setError(null)
    setLoading(false)
    setAddress(request.url && pageKey === 'url' ? request.url : '')
    // `request.url` also changes as the user browses; only a new request
    // (nonce) or a different page should reset the bar.
  }, [pageKey, request.nonce])

  useEffect(() => {
    if (siteId) show({ kind: 'site', siteId })
  }, [show, siteId])

  useEffect(() => {
    const controller = new AbortController()
    const load = () => {
      if (localBackend) {
        client
          .previewServers(sessionId, controller.signal)
          .then(result => setServers(result.servers))
          .catch(() => undefined)
      }
      client
        .listSites({ signal: controller.signal })
        .then(all =>
          setSites(
            all
              .filter(site => site.sourceSessionId === sessionId)
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          )
        )
        .catch(() => undefined)
    }
    load()
    const timer = window.setInterval(load, SERVER_POLL_MS)
    return () => {
      controller.abort()
      window.clearInterval(timer)
    }
  }, [client, localBackend, sessionId, workspaceVersion])

  // A chat that built a site opens on it, as the site preview always did.
  const newestSiteId = sites[0]?.id ?? null
  useEffect(() => {
    if (page.kind === 'start' && newestSiteId) {
      show({ kind: 'site', siteId: newestSiteId })
    }
  }, [newestSiteId, page.kind, show])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const url = normalizeBrowserUrl(address)
    if (!url) {
      setError('Enter a web address, such as localhost:5173 or example.com.')
      return
    }
    show({ kind: 'url', url })
  }

  const onNativeEvent = useCallback(
    (event: NativeBrowserEvent) => {
      if (event.kind === 'loading') {
        setLoading(true)
        setError(null)
        if (event.url) setAddress(event.url)
      } else if (event.kind === 'loaded') {
        setLoading(false)
        if (event.url) {
          setAddress(event.url)
          // Remember where the user ended up, without asking for a reload.
          follow(sessionId, event.url)
        }
      } else if (event.kind === 'blocked') {
        setError('That address belongs to Sandwalk and cannot be opened here.')
      }
    },
    [follow, sessionId]
  )

  // A load that fails reports nothing, so never spin forever.
  useEffect(() => {
    if (!loading) return
    const timer = window.setTimeout(() => setLoading(false), LOADING_LIMIT_MS)
    return () => window.clearTimeout(timer)
  }, [loading])

  const currentUrl = page.kind === 'url' ? page.url : null
  const site =
    page.kind === 'site' ? sites.find(row => row.id === page.siteId) : null

  return (
    <div className="flex h-full min-h-0 flex-col" data-browser-panel={sessionId}>
      <header className="sandwalk-shell-nav-strip relative z-20 flex shrink-0 items-center gap-0.5 px-1.5 py-1">
        <ToolbarButton
          label="Back"
          disabled={!native || !currentUrl}
          onClick={() => webview.current?.run('back')}
        >
          <ArrowLeft className="size-3.5" />
        </ToolbarButton>
        <ToolbarButton
          label="Forward"
          disabled={!native || !currentUrl}
          onClick={() => webview.current?.run('forward')}
        >
          <ArrowRight className="size-3.5" />
        </ToolbarButton>
        <ToolbarButton
          label="Reload"
          disabled={!currentUrl}
          onClick={() => {
            if (native) webview.current?.run('reload')
            else reload(sessionId)
          }}
        >
          <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
        </ToolbarButton>
        <form className="mx-1 min-w-0 flex-1" onSubmit={submit}>
          <Input
            value={address}
            onChange={event => setAddress(event.target.value)}
            onFocus={event => event.target.select()}
            placeholder={
              site ? `Site: ${site.name}` : 'Enter a web address'
            }
            aria-label="Web address"
            spellCheck={false}
            autoCapitalize="off"
            autoCorrect="off"
            className="h-7 text-xs"
          />
        </form>
        <ToolbarButton
          label="Open in your browser"
          disabled={!currentUrl}
          onClick={() => {
            if (currentUrl) void openInSystemBrowser(currentUrl)
          }}
        >
          <ExternalLink className="size-3.5" />
        </ToolbarButton>
        {onClose ? (
          <ToolbarButton label="Hide browser" onClick={onClose}>
            <X className="size-3.5" />
          </ToolbarButton>
        ) : null}
      </header>

      {servers.length || sites.length ? (
        <div
          className="chat-scrollbar-x border-border/60 flex shrink-0 items-center gap-1 overflow-x-auto border-b px-2 py-1"
          aria-label="Servers and sites of this chat"
        >
          {servers.map(server => (
            <Chip
              key={`${server.pid}-${server.port}`}
              title={`${server.command} (pid ${server.pid})`}
              active={
                currentUrl !== null &&
                browserUrlLabel(currentUrl) === browserUrlLabel(server.url)
              }
              onClick={() => show({ kind: 'url', url: server.url })}
            >
              <Server className="size-3" />
              {browserUrlLabel(server.url)}
            </Chip>
          ))}
          {sites.map(row => (
            <Chip
              key={row.id}
              title={`Site built in this chat: ${row.name}`}
              active={page.kind === 'site' && page.siteId === row.id}
              onClick={() => show({ kind: 'site', siteId: row.id })}
            >
              <LayoutTemplate className="size-3" />
              {row.name}
            </Chip>
          ))}
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-destructive shrink-0 px-3 py-1.5 text-xs">
          {error}
        </p>
      ) : null}

      {page.kind === 'site' ? (
        <div className="min-h-0 flex-1">
          <SitePreviewPanel
            client={client}
            sessionId={sessionId}
            workspaceVersion={workspaceVersion}
            runActive={runActive}
            siteId={page.siteId}
            embedded
          />
        </div>
      ) : page.kind === 'url' ? (
        native ? (
          <NativeWebview
            ref={webview}
            id={sessionId}
            request={request}
            onEvent={onNativeEvent}
            onError={setError}
          />
        ) : (
          <iframe
            key={request.nonce}
            title="Web page"
            src={request.url}
            sandbox={FRAME_SANDBOX}
            referrerPolicy="no-referrer"
            className="min-h-0 flex-1 bg-white"
          />
        )
      ) : (
        <StartPage
          hasServers={servers.length > 0}
          localBackend={localBackend}
          native={native}
        />
      )}
    </div>
  )
}

function StartPage({
  hasServers,
  localBackend,
  native
}: {
  hasServers: boolean
  localBackend: boolean
  native: boolean
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <Globe2 className="text-muted-foreground size-8" />
      <p className="text-sm font-medium">Open a page</p>
      <p className="text-muted-foreground max-w-72 text-xs">
        {hasServers
          ? 'Type a web address, or pick a server this chat is running above.'
          : localBackend
            ? 'Type a web address. Servers started from this chat\'s folder are listed here.'
            : 'Type a web address. Servers on the remote machine are not reachable from this panel yet.'}
      </p>
      {!native ? (
        <p className="text-muted-foreground max-w-72 text-xs">
          In a web browser, sites that forbid embedding will not load. The
          desktop app opens any page.
        </p>
      ) : null}
    </div>
  )
}

function ToolbarButton({
  label,
  disabled,
  onClick,
  children
}: {
  label: string
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="text-muted-foreground hover:bg-muted hover:text-foreground inline-flex size-7 shrink-0 items-center justify-center rounded-md disabled:pointer-events-none disabled:opacity-40"
    >
      {children}
    </button>
  )
}

function Chip({
  title,
  active,
  onClick,
  children
}: {
  title: string
  active: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      title={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        'text-muted-foreground hover:bg-muted hover:text-foreground inline-flex h-6 shrink-0 items-center gap-1 rounded-md px-2 text-[11px]',
        active && 'bg-muted text-foreground'
      )}
    >
      {children}
    </button>
  )
}
