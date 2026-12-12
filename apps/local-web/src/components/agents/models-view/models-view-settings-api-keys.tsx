import type { IntegrationSummary } from '@sandwalk/agent-ui-core'
import { Check, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Loader, Trash2 } from 'lucide-react'
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'

import { IntegrationIcon } from '@/components/agents/IntegrationIcon'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { copyText } from '@/lib/clipboard'
import { openInSystemBrowser } from '@/lib/desktop'
import { cn } from '@/lib/utils'

import {
  bedrockFieldValue,
  LLM_API_KEY_COPY,
  LLM_API_KEY_ORDER,
  primaryMaskedPreview,
  qwenEndpointValue
} from './models-view-utils'
import { ProviderKeyContext,PROVIDERS_WITH_PLAN_CARD } from './ProviderKeyRow'
import type { CloudKeyStatus } from './use-models-view-api-keys'

function providerCopy(key: string) {
  return LLM_API_KEY_COPY[key as (typeof LLM_API_KEY_ORDER)[number]]
}

function setupHostLabel(url: string, fallback?: string) {
  if (fallback) return fallback
  try {
    return new URL(url).hostname
  } catch {
    return 'provider site'
  }
}

function cloudStatusLabel(status: CloudKeyStatus) {
  if (status === 'connected') {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400">
        <Check className="size-3.5 shrink-0" />
        Connected
      </span>
    )
  }
  if (status === 'expired') {
    return (
      <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
        Key expired
      </span>
    )
  }
  if (status === 'unreachable') {
    return (
      <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
        Unreachable
      </span>
    )
  }
  return (
    <span className="text-muted-foreground block text-xs">Not set up</span>
  )
}

export function ModelsApiKeysSection({
  open,
  providerIntegrations,
  keyDrafts,
  endpointDrafts,
  revealedKeys,
  cloudStatusFor,
  onOpenChange,
  onKeyDraftChange,
  onEndpointDraftChange,
  onRevealedKeyChange,
  onRevealStoredSecret,
  onSaveProviderKey,
  onClearProviderKey,
  onTestProviderKey,
  chatGPTSignIn
}: {
  open: boolean
  providerIntegrations: IntegrationSummary[]
  /** "Continue with ChatGPT" card, rendered above the API-key grid. */
  chatGPTSignIn?: ReactNode
  keyDrafts: Record<string, string>
  endpointDrafts: Record<string, string>
  revealedKeys: Record<string, boolean>
  cloudStatusFor: (integration: IntegrationSummary) => CloudKeyStatus
  onOpenChange: (open: boolean) => void
  onKeyDraftChange: (key: string, value: string) => void
  onEndpointDraftChange: (key: string, value: string) => void
  onRevealedKeyChange: (key: string, revealed: boolean) => void
  /** Load the saved secret into the draft for show/copy. */
  onRevealStoredSecret: (key: string) => Promise<string>
  onSaveProviderKey: (
    integration: IntegrationSummary
  ) => Promise<{ ok: boolean; message: string } | void> | void
  onClearProviderKey: (integration: IntegrationSummary) => Promise<void> | void
  onTestProviderKey: (
    key: string
  ) => Promise<{ ok: boolean; message: string }>
}) {
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const probedKeys = useRef(new Set<string>())
  const [pendingAction, setPendingAction] = useState<
    'test' | 'save' | 'remove' | 'reveal' | 'copy' | null
  >(null)
  const [copied, setCopied] = useState(false)
  const [testResult, setTestResult] = useState<{
    ok: boolean
    message: string
  } | null>(null)

  const activeIntegration = useMemo(
    () =>
      providerIntegrations.find(item => item.key === activeKey) || null,
    [activeKey, providerIntegrations]
  )

  useEffect(() => {
    setTestResult(null)
    setPendingAction(null)
    setCopied(false)
  }, [activeKey])

  // A saved key is not proof it still works. Check OpenCode once per visit
  // so an expired key shows as failed instead of Connected.
  useEffect(() => {
    const opencode = providerIntegrations.find(item => item.key === 'opencode')
    if (!opencode?.configured || probedKeys.current.has('opencode')) return
    probedKeys.current.add('opencode')
    void onTestProviderKey('opencode')
  }, [onTestProviderKey, providerIntegrations])

  // A provider with a plan sign-in keeps its API key inside that card.
  const planCardKeys = useMemo(() => {
    const merged: readonly string[] = chatGPTSignIn ? PROVIDERS_WITH_PLAN_CARD : []
    return new Set(merged)
  }, [chatGPTSignIn])
  const keyOnlyIntegrations = useMemo(
    () => providerIntegrations.filter(item => !planCardKeys.has(item.key)),
    [planCardKeys, providerIntegrations]
  )
  const providerKeys = useMemo(
    () => ({
      statusFor: (integrationKey: string) => {
        const integration = providerIntegrations.find(item => item.key === integrationKey)
        if (!integration) return null
        const status = cloudStatusFor(integration)
        return status === 'connected' || status === 'unreachable' || status === 'expired'
          ? status
          : 'unset'
      },
      open: (integrationKey: string) => setActiveKey(integrationKey)
    }),
    [cloudStatusFor, providerIntegrations]
  )

  const toggleReveal = async () => {
    if (!activeIntegration) return
    const key = activeIntegration.key
    const showing = Boolean(revealedKeys[key])
    if (showing) {
      onRevealedKeyChange(key, false)
      return
    }
    // Load stored secret when draft is empty so Show reveals the real key.
    if (activeIntegration.configured && !(keyDrafts[key] || '').trim()) {
      setPendingAction('reveal')
      try {
        const value = await onRevealStoredSecret(key)
        if (value) onKeyDraftChange(key, value)
        onRevealedKeyChange(key, true)
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Unable to reveal saved key'
        )
      } finally {
        setPendingAction(null)
      }
      return
    }
    onRevealedKeyChange(key, true)
  }

  const copySecret = async () => {
    if (!activeIntegration) return
    const key = activeIntegration.key
    let value = (keyDrafts[key] || '').trim()
    if (!value && activeIntegration.configured) {
      setPendingAction('copy')
      try {
        value = (await onRevealStoredSecret(key)).trim()
        if (value) {
          onKeyDraftChange(key, value)
          onRevealedKeyChange(key, true)
        }
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Unable to copy saved key'
        )
        setPendingAction(null)
        return
      } finally {
        setPendingAction(null)
      }
    }
    if (!value) {
      toast.error('No API key to copy')
      return
    }
    const ok = await copyText(value)
    if (ok) {
      setCopied(true)
      toast.success('API key copied')
      window.setTimeout(() => setCopied(false), 1500)
    } else {
      toast.error('Could not copy — select the key manually')
    }
  }

  useEffect(() => {
    if (!activeIntegration || activeIntegration.key !== 'qwen') return
    if (Object.prototype.hasOwnProperty.call(endpointDrafts, 'qwen')) return
    onEndpointDraftChange('qwen', qwenEndpointValue(activeIntegration))
  }, [activeIntegration, endpointDrafts, onEndpointDraftChange])

  useEffect(() => {
    if (!activeIntegration || activeIntegration.key !== 'bedrock') return
    if (!Object.prototype.hasOwnProperty.call(endpointDrafts, 'bedrock_region')) {
      onEndpointDraftChange(
        'bedrock_region',
        bedrockFieldValue(activeIntegration, 'AWS_REGION') || 'us-east-1'
      )
    }
    if (!Object.prototype.hasOwnProperty.call(endpointDrafts, 'bedrock_profile')) {
      onEndpointDraftChange(
        'bedrock_profile',
        bedrockFieldValue(activeIntegration, 'AWS_PROFILE')
      )
    }
  }, [activeIntegration, endpointDrafts, onEndpointDraftChange])

  const activeCopy = activeIntegration
    ? providerCopy(activeIntegration.key)
    : null
  const activeDraft = activeIntegration
    ? keyDrafts[activeIntegration.key] || ''
    : ''
  const activeEndpoint =
    activeIntegration?.key === 'qwen'
      ? (endpointDrafts.qwen ?? qwenEndpointValue(activeIntegration))
      : ''
  const busy = pendingAction !== null
  const isBedrock = activeIntegration?.key === 'bedrock'
  const canTest = Boolean(
    activeIntegration &&
      (isBedrock || activeIntegration.configured || activeDraft.trim())
  )

  const runTest = async () => {
    if (!activeIntegration) return
    setPendingAction('test')
    setTestResult(null)
    try {
      if (typeof onTestProviderKey !== 'function') {
        setTestResult({
          ok: false,
          message: 'Test is unavailable. Reload the Models page and try again.'
        })
        return
      }
      // Draft key or Qwen endpoint change → Save path persists then probes.
      if (
        activeDraft.trim() ||
        activeIntegration.key === 'qwen' ||
        activeIntegration.key === 'bedrock'
      ) {
        const result = await onSaveProviderKey(activeIntegration)
        if (result) setTestResult(result)
        return
      }
      const result = await onTestProviderKey(activeIntegration.key)
      setTestResult(result)
    } catch (err) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error ? err.message : 'Unable to test API key.'
      })
    } finally {
      setPendingAction(null)
    }
  }

  const runSave = async () => {
    if (!activeIntegration) return
    setPendingAction('save')
    setTestResult(null)
    try {
      const result = await onSaveProviderKey(activeIntegration)
      if (result) setTestResult(result)
    } catch (err) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error ? err.message : 'Unable to save API key.'
      })
    } finally {
      setPendingAction(null)
    }
  }

  const runClear = async () => {
    if (!activeIntegration) return
    setPendingAction('remove')
    setTestResult(null)
    try {
      await onClearProviderKey(activeIntegration)
      setActiveKey(null)
    } catch (err) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error ? err.message : 'Unable to remove API key.'
      })
    } finally {
      setPendingAction(null)
    }
  }

  return (
    <section className="space-y-4">
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={() => onOpenChange(!open)}
      >
        <div className="min-w-0 pr-3">
          <h3 className="text-base font-semibold">Cloud</h3>
          <p className="text-muted-foreground mt-1 text-sm">
            Sign in with a plan you already pay for, or add an API key.
          </p>
        </div>
        <ChevronDown
          className={cn(
            'text-muted-foreground size-4 shrink-0 transition-transform',
            open && 'rotate-180'
          )}
        />
      </button>

      {open ? (
        <div className="space-y-4">
          {keyOnlyIntegrations.length === 0 && !chatGPTSignIn ? (
            <p className="text-muted-foreground text-sm">
              No LLM provider integrations available from the agent backend.
            </p>
          ) : (
            <ProviderKeyContext.Provider value={providerKeys}>
              <div className="grid grid-cols-1 items-start gap-2 lg:grid-cols-3">
                {chatGPTSignIn}
                {keyOnlyIntegrations.map(integration => {
                const copy = providerCopy(integration.key)
                const title =
                  copy?.cardTitle || integration.name || integration.key
                return (
                  <button
                    key={integration.key}
                    type="button"
                    onClick={() => setActiveKey(integration.key)}
                    className="hover:bg-muted/40 flex h-[4.75rem] items-center gap-3 rounded-xl border px-2.5 text-left transition-colors"
                  >
                    <span className="bg-muted/60 grid size-8 shrink-0 place-items-center rounded-full">
                      <IntegrationIcon integration={integration} size="sm" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">
                        {title}
                      </span>
                      {cloudStatusLabel(cloudStatusFor(integration))}
                    </span>
                    <ChevronRight className="text-muted-foreground size-4 shrink-0" />
                  </button>
                )
              })}
              </div>
            </ProviderKeyContext.Provider>
          )}
        </div>
      ) : null}

      <Dialog
        open={Boolean(activeIntegration)}
        onOpenChange={next => {
          if (!next) setActiveKey(null)
        }}
      >
        <DialogContent className="max-w-lg">
          {activeIntegration ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-3">
                  <span className="bg-muted/50 grid size-9 place-items-center rounded-lg">
                    <IntegrationIcon
                      integration={activeIntegration}
                      size="sm"
                    />
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate">
                      {activeCopy?.title ||
                        `${activeIntegration.name} API Key`}
                    </span>
                    <span className="text-muted-foreground text-xs font-normal">
                      {cloudStatusFor(activeIntegration) === 'connected'
                        ? isBedrock
                          ? 'IAM connected'
                          : 'Secret saved'
                        : cloudStatusFor(activeIntegration) === 'unreachable'
                          ? isBedrock
                            ? 'IAM unreachable'
                            : 'Key saved · unreachable'
                          : isBedrock
                            ? 'Uses AWS CLI / IAM'
                            : 'Not set'}
                    </span>
                  </span>
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-4">
                <p className="text-muted-foreground text-sm leading-relaxed">
                  {activeCopy?.description || activeIntegration.description}
                </p>

                {isBedrock ? (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <label
                        htmlFor="bedrock-region"
                        className="text-muted-foreground text-xs font-medium"
                      >
                        AWS region
                      </label>
                      <Input
                        id="bedrock-region"
                        value={endpointDrafts.bedrock_region ?? 'us-east-1'}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={event =>
                          onEndpointDraftChange(
                            'bedrock_region',
                            event.target.value
                          )
                        }
                        placeholder="us-east-1"
                        className="bg-muted/40 font-mono text-sm"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="bedrock-profile"
                        className="text-muted-foreground text-xs font-medium"
                      >
                        AWS profile
                      </label>
                      <Input
                        id="bedrock-profile"
                        value={endpointDrafts.bedrock_profile ?? ''}
                        autoComplete="off"
                        spellCheck={false}
                        onChange={event =>
                          onEndpointDraftChange(
                            'bedrock_profile',
                            event.target.value
                          )
                        }
                        placeholder="default (or leave blank)"
                        className="bg-muted/40 font-mono text-sm"
                      />
                    </div>
                    <ol className="text-muted-foreground list-decimal space-y-1 pl-4 text-xs leading-relaxed">
                      <li>
                        Attach{' '}
                        <code className="text-foreground">bedrock:InvokeModel</code>,{' '}
                        <code className="text-foreground">
                          InvokeModelWithResponseStream
                        </code>
                        ,{' '}
                        <code className="text-foreground">
                          ListFoundationModels
                        </code>
                        , and{' '}
                        <code className="text-foreground">
                          ListInferenceProfiles
                        </code>
                        .
                      </li>
                      <li>
                        Run <code className="text-foreground">aws configure</code>{' '}
                        or <code className="text-foreground">aws configure sso</code>{' '}
                        then <code className="text-foreground">aws sso login</code>.
                      </li>
                      <li>
                        Check with{' '}
                        <code className="text-foreground">
                          aws sts get-caller-identity
                        </code>
                        , then Test here.
                      </li>
                    </ol>
                    <details className="rounded-lg border px-3 py-2">
                      <summary className="cursor-pointer text-sm font-medium">
                        Access keys (optional)
                      </summary>
                      <div className="mt-3 space-y-2">
                        <Input
                          type="text"
                          value={activeDraft}
                          autoComplete="off"
                          onChange={event =>
                            onKeyDraftChange(
                              activeIntegration.key,
                              event.target.value
                            )
                          }
                          placeholder="AWS_ACCESS_KEY_ID"
                          className="bg-muted/40 font-mono text-sm"
                        />
                        <Input
                          type="password"
                          value={endpointDrafts.bedrock_secret ?? ''}
                          autoComplete="off"
                          onChange={event =>
                            onEndpointDraftChange(
                              'bedrock_secret',
                              event.target.value
                            )
                          }
                          placeholder="AWS_SECRET_ACCESS_KEY"
                          className="bg-muted/40 font-mono text-sm"
                        />
                        <Input
                          type="password"
                          value={endpointDrafts.bedrock_token ?? ''}
                          autoComplete="off"
                          onChange={event =>
                            onEndpointDraftChange(
                              'bedrock_token',
                              event.target.value
                            )
                          }
                          placeholder="AWS_SESSION_TOKEN (optional)"
                          className="bg-muted/40 font-mono text-sm"
                        />
                      </div>
                    </details>
                  </div>
                ) : (
                <div className="relative">
                  <Input
                    type={
                      revealedKeys[activeIntegration.key] ? 'text' : 'password'
                    }
                    value={activeDraft}
                    autoComplete="off"
                    autoFocus
                    onChange={event =>
                      onKeyDraftChange(
                        activeIntegration.key,
                        event.target.value
                      )
                    }
                    placeholder={
                      activeIntegration.configured
                        ? primaryMaskedPreview(activeIntegration) ||
                          'Secret saved. Enter a new key to replace it.'
                        : activeCopy?.placeholderUnset ||
                          `Enter your ${activeIntegration.name} API Key`
                    }
                    className="bg-muted/40 pr-16 font-mono text-sm"
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void runSave()
                      }
                    }}
                  />
                  <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground grid size-7 place-items-center rounded-md"
                      aria-label="Copy API key"
                      title="Copy API key"
                      disabled={busy}
                      onClick={() => void copySecret()}
                    >
                      {pendingAction === 'copy' ? (
                        <Loader className="size-4 animate-spin" />
                      ) : copied ? (
                        <Check className="size-4 text-emerald-600 dark:text-emerald-400" />
                      ) : (
                        <Copy className="size-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      className="text-muted-foreground hover:text-foreground grid size-7 place-items-center rounded-md"
                      aria-label={
                        revealedKeys[activeIntegration.key]
                          ? 'Hide API key'
                          : 'Show API key'
                      }
                      title={
                        revealedKeys[activeIntegration.key]
                          ? 'Hide API key'
                          : 'Show API key'
                      }
                      disabled={busy}
                      onClick={() => void toggleReveal()}
                    >
                      {pendingAction === 'reveal' ? (
                        <Loader className="size-4 animate-spin" />
                      ) : revealedKeys[activeIntegration.key] ? (
                        <EyeOff className="size-4" />
                      ) : (
                        <Eye className="size-4" />
                      )}
                    </button>
                  </div>
                </div>
                )}

                {activeIntegration.key === 'qwen' ? (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="qwen-endpoint"
                      className="text-muted-foreground text-xs font-medium"
                    >
                      OpenAI-compatible endpoint
                    </label>
                    <Input
                      id="qwen-endpoint"
                      type="url"
                      value={activeEndpoint}
                      autoComplete="off"
                      spellCheck={false}
                      onChange={event =>
                        onEndpointDraftChange('qwen', event.target.value)
                      }
                      placeholder="https://token-plan.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1"
                      className="bg-muted/40 font-mono text-sm"
                    />
                    <p className="text-muted-foreground text-xs leading-relaxed">
                      Leave blank to auto-detect on Test. Paste the OpenAI
                      Compatible URL from your Qwen Cloud API Keys page.
                    </p>
                  </div>
                ) : null}

                {activeIntegration.setupUrl && !isBedrock ? (
                  <p className="text-muted-foreground text-sm">
                    No key yet?{' '}
                    <button
                      type="button"
                      className="text-foreground underline underline-offset-2"
                      onClick={() =>
                        void openInSystemBrowser(activeIntegration.setupUrl!)
                      }
                    >
                      Create one at{' '}
                      {setupHostLabel(
                        activeIntegration.setupUrl,
                        activeCopy?.hostLabel
                      )}{' '}
                      ↗
                    </button>
                  </p>
                ) : null}

                {testResult ? (
                  <p
                    className={cn(
                      'rounded-md px-3 py-2 text-sm',
                      testResult.ok
                        ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                        : 'bg-amber-500/15 text-amber-900 dark:text-amber-200'
                    )}
                  >
                    {testResult.message}
                  </p>
                ) : null}
              </div>

              <DialogFooter className="gap-2 sm:justify-between">
                <div className="flex flex-wrap gap-2">
                  {activeIntegration.configured ? (
                    <Button
                      variant="ghost"
                      className="text-destructive hover:text-destructive"
                      disabled={busy}
                      onClick={() => void runClear()}
                    >
                      {pendingAction === 'remove' ? (
                        <Loader className="animate-spin" />
                      ) : (
                        <Trash2 />
                      )}
                      Remove
                    </Button>
                  ) : null}
                  <Button
                    variant="ghost"
                    disabled={!canTest || busy}
                    onClick={() => void runTest()}
                  >
                    {pendingAction === 'test' ? (
                      <Loader className="animate-spin" />
                    ) : null}
                    Test
                  </Button>
                </div>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button
                    variant="ghost"
                    disabled={busy}
                    onClick={() => setActiveKey(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    disabled={busy || (!isBedrock && !activeDraft.trim())}
                    onClick={() => void runSave()}
                  >
                    {pendingAction === 'save' ? (
                      <Loader className="animate-spin" />
                    ) : null}
                    Save
                  </Button>
                </div>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  )
}
