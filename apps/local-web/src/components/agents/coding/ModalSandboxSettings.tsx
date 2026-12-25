import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { SandboxSettings, SessionSandboxStatus } from '@sandwalk/agent-ui-core'
import { useEffect, useRef, useState } from 'react'

import { ComposerSandboxModalConfig } from '@/components/agents/composer/ComposerSandboxModalConfig'
import {
  draftFromSandboxStatus,
  type SandboxDraft
} from '@/components/agents/composer/sandbox-utils'
import { cn } from '@/lib/utils'

/** The saved settings, shaped like a chat's sandbox status for the shared form. */
export function statusFromSettings(
  settings: SandboxSettings
): SessionSandboxStatus {
  return {
    backend: 'modal',
    modalConfigured: settings.modalConfigured,
    computeType: settings.computeType === 'gpu' ? 'gpu' : 'cpu',
    gpuClass: settings.gpuClass,
    cpuCores: settings.cpuCores,
    ramGb: settings.ramGb,
    cpuImage: settings.cpuImage,
    gpuImage: settings.gpuImage,
    baseImage:
      settings.computeType === 'gpu' ? settings.gpuImage : settings.cpuImage,
    configuredIdleTimeoutSeconds: settings.idleTtlSeconds,
    configuredMaxLifetimeSeconds: settings.maxLifetimeSeconds
  } as SessionSandboxStatus
}

/** How long to wait after the last change before saving. */
const SAVE_DELAY_MS = 400

/**
 * Modal settings for the next chat, edited inside the Run on menu. They are
 * the saved defaults every new sandbox starts with, so a change here also
 * shows on the Sandbox settings page. Changes save on their own.
 */
export function ModalSandboxSettings({
  client,
  settings,
  onSaved
}: {
  client: LocalAgentClient
  settings: SandboxSettings
  onSaved: (settings: SandboxSettings) => void
}) {
  const [status, setStatus] = useState(() => statusFromSettings(settings))
  const [draft, setDraft] = useState<SandboxDraft>(() =>
    draftFromSandboxStatus(statusFromSettings(settings))
  )
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<number | null>(null)
  const pending = useRef<SandboxDraft | null>(null)

  const saveRef = useRef<(next: SandboxDraft) => Promise<void>>(async () => {})
  const save = async (next: SandboxDraft) => {
    pending.current = null
    setState('saving')
    try {
      const saved = await client.updateSandboxSettings({
        computeType: next.computeType,
        gpuClass: next.gpuClass,
        cpuCores: next.cpuCores,
        ramGb: next.ramGb,
        idleTtlSeconds: next.idleTimeoutSeconds,
        maxLifetimeSeconds: next.maxLifetimeSeconds
      })
      setStatus(statusFromSettings(saved))
      setError(null)
      setState('saved')
      onSaved(saved)
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not save the settings.'
      )
      setState('idle')
    }
  }

  saveRef.current = save

  // A change still waiting when the menu closes is saved, not dropped.
  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
      if (pending.current) void saveRef.current(pending.current)
    },
    []
  )

  const change = (updater: (current: SandboxDraft) => SandboxDraft) => {
    const next = updater(draft)
    setDraft(next)
    pending.current = next
    setState('idle')
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = null
      void save(next)
    }, SAVE_DELAY_MS)
  }

  return (
    <div className="space-y-1.5 px-0.5 pt-1.5 pb-1" data-testid="modal-settings">
      <ComposerSandboxModalConfig
        sandboxStatus={status}
        sandboxDraft={{ ...draft, backend: 'modal' }}
        sandboxPhase="idle"
        sandboxConfirming={false}
        onDraftChange={change}
      />
      <p
        className={cn('px-0.5 text-[10px]', error ? 'text-destructive' : 'text-muted-foreground')}
        role={error ? 'alert' : undefined}
      >
        {error ??
          (state === 'saving'
            ? 'Saving…'
            : state === 'saved'
              ? 'Saved. New sandboxes start with these settings.'
              : 'Changes save on their own and become the default for new sandboxes.')}
      </p>
    </div>
  )
}
