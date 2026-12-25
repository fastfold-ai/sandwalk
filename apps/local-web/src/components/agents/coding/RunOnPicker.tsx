import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { SandboxSettings, SshHost } from '@sandwalk/agent-ui-core'
import {
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Laptop,
  MonitorUp
} from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { ModalSandboxSettings } from '@/components/agents/coding/ModalSandboxSettings'
import {
  hostTarget,
  RunOnRemoteMenu
} from '@/components/agents/coding/RunOnRemoteMenu'
import { ModalGlyph } from '@/components/agents/composer/ModalGlyph'
import {
  Popover,
  PopoverContent,
  PopoverTrigger
} from '@/components/ui/popover'
import { isLocalBackendUrl, readStoredBackendUrl } from '@/lib/backend-url'
import { isTauri, platformOS } from '@/lib/desktop'
import type { DraftRunTarget } from '@/lib/draft-repository'
import { requestOpenRemote } from '@/lib/open-remote'
import { readCachedRemoteHostname } from '@/lib/remote-hostname'
import { cn } from '@/lib/utils'

const SANDBOX_SETTINGS_PATH = '/dashboard/agent/sandbox'
// Width of a submenu (w-72) plus its gap, to decide which side it opens on.
const SUBMENU_WIDTH_PX = 296
// One row style for the menu and its submenus. Hover is the only highlight:
// the current choice is marked with a check, not a second background.
const ROW =
  'hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm'

/**
 * Name of the machine this window's agent runs on. A window opened on a
 * remote machine names that machine, not the laptop showing it.
 */
export function thisMachineLabel(): string {
  const backendUrl = readStoredBackendUrl()
  if (!isLocalBackendUrl(backendUrl)) {
    return readCachedRemoteHostname(backendUrl) || 'Remote machine'
  }
  return platformOS() === 'macos' ? 'This Mac' : 'This PC'
}

/**
 * Subscription models (Claude, Codex, OpenCode and the like) run through
 * their own command-line tool. That tool runs its shell and edits files on
 * this machine, so a sandbox picked here would sit unused.
 */
export function runsItsOwnTools(provider: string | null | undefined): boolean {
  return Boolean(provider && provider.endsWith('-plan'))
}

/**
 * Where a new chat runs: this machine, a sandbox, or another machine over
 * SSH. Sandbox and Remote machine open a submenu on hover. The first two are a setting of the chat. A remote machine is a
 * different Sandwalk server, so picking one opens a window connected to it.
 */
export function RunOnPicker({
  client,
  value,
  repositoryName = null,
  provider = null,
  continueSessionId = null,
  status = null,
  side = 'bottom',
  triggerClassName,
  onChange
}: {
  client: LocalAgentClient
  value: DraftRunTarget
  /** Repository picked for this chat, to say what the sandbox does with it. */
  repositoryName?: string | null
  /** Provider of the model picked for this chat. */
  provider?: string | null
  /**
   * Set for a chat that already exists. The menu then reads "Continue on":
   * a sandbox takes over the chat's tools, and a remote machine receives
   * the chat instead of opening an empty window.
   */
  continueSessionId?: string | null
  /** Short state shown next to the name, such as "Starting". */
  status?: string | null
  side?: 'top' | 'bottom'
  triggerClassName?: string
  onChange: (value: DraftRunTarget) => void
}) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [sub, setSub] = useState<'sandbox' | 'remote' | null>(null)
  // True when a submenu has no room on the right and opens on the left.
  const [flip, setFlip] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [settings, setSettings] = useState<SandboxSettings | null>(null)
  const [settingsFailed, setSettingsFailed] = useState(false)
  const [hosts, setHosts] = useState<SshHost[]>([])
  const machine = thisMachineLabel()
  const sandboxUnused = runsItsOwnTools(provider)
  const modalConfigured = settings
    ? Boolean(settings.modalConfigured)
    : settingsFailed
      ? false
      : null
  // These are the defaults for new sandboxes. A chat that already has one
  // changes its machine from the + menu, so they are left out there.
  const showSettings =
    value === 'modal' &&
    modalConfigured === true &&
    !sandboxUnused &&
    !continueSessionId
  const canOpenWindows = isTauri()

  useEffect(() => {
    if (!open) return
    let cancelled = false
    setSettingsFailed(false)
    client
      .getSandboxSettings()
      .then(next => {
        if (!cancelled) setSettings(next)
      })
      .catch(() => {
        if (!cancelled) setSettingsFailed(true)
      })
    if (canOpenWindows) {
      client
        .listSshHosts(true)
        .then(rows => {
          if (!cancelled) setHosts(rows)
        })
        .catch(() => {
          if (!cancelled) setHosts([])
        })
    }
    return () => {
      cancelled = true
    }
  }, [canOpenWindows, client, open])

  const filteredHosts = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return hosts
    return hosts.filter(
      host =>
        host.alias.toLowerCase().includes(needle) ||
        hostTarget(host).toLowerCase().includes(needle)
    )
  }, [hosts, query])

  const close = () => {
    setOpen(false)
    setSub(null)
    setQuery('')
  }

  const openSub = (next: 'sandbox' | 'remote') => {
    const rect = menuRef.current?.getBoundingClientRect()
    if (rect) setFlip(rect.right + SUBMENU_WIDTH_PX > window.innerWidth)
    setSub(next)
  }

  const pick = (next: DraftRunTarget) => {
    onChange(next)
    close()
  }

  const connect = (sshTarget?: string) => {
    close()
    requestOpenRemote(sshTarget, continueSessionId)
  }

  return (
    <Popover
      open={open}
      onOpenChange={next => {
        setOpen(next)
        if (!next) {
          setSub(null)
          setQuery('')
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={continueSessionId ? 'Continue on' : 'Run on'}
          className={cn(
            'text-muted-foreground hover:text-foreground inline-flex max-w-[14rem] items-center gap-1.5 rounded-md px-1 py-1 text-sm',
            triggerClassName
          )}
        >
          {value === 'modal' ? (
            <ModalGlyph className="size-3.5 shrink-0" />
          ) : (
            <Laptop className="size-3.5 shrink-0" />
          )}
          <span className="truncate font-medium">
            {value === 'modal' ? 'Modal sandbox' : machine}
          </span>
          {status ? (
            <span className="shrink-0 opacity-70">{status}</span>
          ) : null}
          <ChevronDown className="size-3.5 shrink-0 opacity-70" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        ref={menuRef}
        data-run-on-menu=""
        align="start"
        side={side}
        // Submenus open beside the menu, so it must not clip them.
        className="relative w-56 gap-0 overflow-visible p-1.5"
        sideOffset={8}
      >
        <div className="text-muted-foreground px-2 py-1 text-[11px] font-medium">
          {continueSessionId ? 'Continue on' : 'Run on'}
        </div>
        <button
          type="button"
          className={ROW}
          onMouseEnter={() => setSub(null)}
          onFocus={() => setSub(null)}
          onClick={() => pick('local')}
        >
          <Laptop className="text-muted-foreground size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">{machine}</span>
          {value === 'local' ? <Check className="size-3.5 shrink-0" /> : null}
        </button>
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={sub === 'sandbox'}
          className={cn(ROW, sub === 'sandbox' && 'bg-muted')}
          onMouseEnter={() => openSub('sandbox')}
          onFocus={() => openSub('sandbox')}
          onClick={() => openSub('sandbox')}
        >
          <Box className="text-muted-foreground size-3.5 shrink-0" />
          <span className="min-w-0 flex-1 truncate">Sandbox</span>
          {value === 'modal' ? <Check className="size-3.5 shrink-0" /> : null}
          <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
        </button>
        {canOpenWindows ? (
          <button
            type="button"
            aria-haspopup="menu"
            aria-expanded={sub === 'remote'}
            className={cn(ROW, sub === 'remote' && 'bg-muted')}
            onMouseEnter={() => openSub('remote')}
            onFocus={() => openSub('remote')}
            onClick={() => openSub('remote')}
          >
            <MonitorUp className="text-muted-foreground size-3.5 shrink-0" />
            <span className="min-w-0 flex-1 truncate">Remote machine</span>
            <ChevronRight className="text-muted-foreground size-3.5 shrink-0" />
          </button>
        ) : null}

        {sub ? (
          <div
            role="menu"
            aria-label={sub === 'sandbox' ? 'Sandbox' : 'Remote machine'}
            className={cn(
              'bg-popover text-popover-foreground absolute z-10 w-72 rounded-lg border p-1.5 shadow-md',
              flip ? 'right-full mr-1' : 'left-full ml-1',
              side === 'top' ? 'bottom-0' : 'top-0'
            )}
          >
            {sub === 'sandbox' ? (
              <>
                <button
                  type="button"
                  className={ROW}
                  onClick={() => {
                    if (modalConfigured === false) {
                      close()
                      navigate(SANDBOX_SETTINGS_PATH)
                      return
                    }
                    if (continueSessionId) {
                      pick('modal')
                      return
                    }
                    // Stay open: the sandbox settings appear below.
                    onChange('modal')
                  }}
                >
                  <ModalGlyph className="size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1 truncate">Modal</span>
                  {modalConfigured === false ? (
                    <>
                      <span className="text-muted-foreground shrink-0 text-xs">
                        Not connected
                      </span>
                      <span className="text-foreground shrink-0 text-xs">
                        Set up
                      </span>
                    </>
                  ) : sandboxUnused ? (
                    <span className="text-muted-foreground shrink-0 text-xs">
                      Not used by this model
                    </span>
                  ) : value === 'modal' ? (
                    <Check className="size-3.5 shrink-0" />
                  ) : null}
                </button>
                {sandboxUnused ? (
                  <p className="text-muted-foreground px-2 pt-1 pb-1.5 text-xs">
                    The model picked for this chat runs its own tools on{' '}
                    {machine}, so it will not use the sandbox. Pick an API
                    model to run in Modal.
                  </p>
                ) : null}
                {showSettings && settings ? (
                  <div className="border-border/60 mt-1 border-t">
                    <div className="flex items-center justify-between px-2 pt-2">
                      <span className="text-muted-foreground text-[11px] font-medium">
                        Sandbox settings
                      </span>
                      <Link
                        to={SANDBOX_SETTINGS_PATH}
                        onClick={close}
                        className="text-muted-foreground hover:text-foreground text-[11px] underline-offset-2 hover:underline"
                      >
                        Images and packages
                      </Link>
                    </div>
                    <ModalSandboxSettings
                      client={client}
                      settings={settings}
                      onSaved={setSettings}
                    />
                  </div>
                ) : null}
                {!sandboxUnused && value === 'modal' && repositoryName ? (
                  <p className="text-muted-foreground px-2 pt-1 pb-1.5 text-xs">
                    The sandbox gets a copy of the files, without git history
                    or git-ignored files such as .env. Changes are copied back
                    to your folder after each run. Commit from this machine.
                  </p>
                ) : null}
              </>
            ) : (
              <RunOnRemoteMenu
                hosts={filteredHosts}
                anyHosts={hosts.length > 0}
                query={query}
                continuing={Boolean(continueSessionId)}
                rowClassName={ROW}
                onQueryChange={setQuery}
                onConnect={connect}
              />
            )}
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  )
}
