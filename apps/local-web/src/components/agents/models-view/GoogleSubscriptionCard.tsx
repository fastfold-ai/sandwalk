import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { Plus } from 'lucide-react'
import { useMemo, useState } from 'react'

import { PlanLoginPrompt } from '@/components/agents/models-view/PlanLoginPrompt'
import { PlanSubscriptionCard } from '@/components/agents/models-view/PlanSubscriptionCard'

/** Google plan via the Antigravity CLI, or a Gemini API key, in one card. */
export function GoogleSubscriptionCard({
  client,
  onChanged
}: {
  client: LocalAgentClient
  onChanged?: () => void | Promise<void>
}) {
  const api = useMemo(
    () => ({
      list: () => client.listGoogleAccounts(),
      start: (extra?: { mode?: string; project?: string; location?: string }) =>
        client.startGoogleLogin({
          mode: extra?.mode === 'enterprise' ? 'enterprise' : 'personal',
          project: extra?.project,
          location: extra?.location
        }),
      cancel: () => client.cancelGoogleLogin(),
      logout: () => client.logoutGoogle()
    }),
    [client]
  )
  return (
    <PlanSubscriptionCard
      name="Google"
      provider="google-plan"
      cliName="the Google CLI"
      icon={<img src="/gemini.png" alt="" className="size-4" />}
      api={api}
      apiKey={{
        integrationKey: 'google',
        label: 'Gemini',
        hint: 'A Gemini API key keeps Sandwalk tools, MCP, and skills. The Google plan above does not.'
      }}
      limitation="The Google plan runs in the Google CLI. Sandwalk tools are not included. Use the Gemini API key when you need those."
      renderSignIn={actions => <GoogleSignInChooser {...actions} />}
      onChanged={onChanged}
    />
  )
}

const LOCATIONS = [
  { id: 'global', label: 'Global' },
  { id: 'us', label: 'United States' },
  { id: 'eu', label: 'European Union' }
] as const

function GoogleSignInChooser({
  busy,
  phase,
  detail,
  code,
  url,
  start,
  cancel
}: {
  busy: boolean
  phase: string
  detail: string | null
  code?: string | null
  url?: string | null
  start: (extra?: { mode?: string; project?: string; location?: string }) => void
  cancel: () => void
}) {
  const [mode, setMode] = useState<'personal' | 'enterprise'>('personal')
  const [project, setProject] = useState('')
  const [location, setLocation] = useState<(typeof LOCATIONS)[number]['id']>('global')
  const waiting = phase === 'installing' || phase === 'waiting'
  const projectMissing = mode === 'enterprise' && project.trim() === ''

  if (waiting) {
    return (
      <PlanLoginPrompt
        phase={phase}
        detail={detail}
        code={code}
        url={url}
        idleLabel="Sign in with Google"
        onStart={() => undefined}
        onCancel={cancel}
      />
    )
  }

  return (
    <div className="border-t">
      <div className="space-y-3 px-3 py-3">
      <div className="bg-muted/60 inline-flex rounded-full p-0.5 text-xs">
        {(
          [
            ['personal', 'Personal account'],
            ['enterprise', 'Gemini Enterprise']
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={
              mode === id
                ? 'bg-background rounded-full px-2.5 py-1 font-medium shadow-sm'
                : 'text-muted-foreground rounded-full px-2.5 py-1'
            }
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-muted-foreground text-xs leading-relaxed">
        {mode === 'personal'
          ? 'For a personal Google account. Free, Pro, and Ultra plans sign in here.'
          : 'For a work or school account with Gemini Enterprise through Google Cloud. Ask your administrator for the licensed project and location.'}
      </p>
      {mode === 'enterprise' ? (
        <div className="space-y-2">
          <label className="block text-xs font-medium" htmlFor="google-project">
            Google Cloud project ID
          </label>
          <input
            id="google-project"
            value={project}
            onChange={event => setProject(event.target.value)}
            placeholder="my-gcp-project"
            className="border-input bg-background h-8 w-full rounded-md border px-2 text-sm"
          />
          <label className="block text-xs font-medium" htmlFor="google-location">
            Location
          </label>
          <select
            id="google-location"
            value={location}
            onChange={event =>
              setLocation(event.target.value as (typeof LOCATIONS)[number]['id'])
            }
            className="border-input bg-background h-8 rounded-md border px-2 text-sm"
          >
            {LOCATIONS.map(item => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      </div>
      <button
        type="button"
        disabled={busy || projectMissing}
        onClick={() =>
          start(
            mode === 'enterprise'
              ? { mode: 'enterprise', project: project.trim(), location }
              : { mode: 'personal' }
          )
        }
        className="hover:bg-muted/40 flex w-full items-center gap-3 border-t px-3 py-2.5 text-left text-sm disabled:opacity-40"
      >
        <span className="text-muted-foreground grid size-8 place-items-center rounded-full border border-dashed">
          <Plus className="size-3.5" />
        </span>
        Continue with Google
      </button>
    </div>
  )
}
