import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import { ChevronRight } from 'lucide-react'
import type {
  IntegrationSummary,
  ModelProfile,
  RuntimeSettings
} from '@sandwalk/agent-ui-core'
import { useCallback, useEffect, useMemo, useState } from 'react'

import { IntegrationIcon } from '@/components/agents/IntegrationIcon'
import {
  type ComposerModelOption,
  toComposerModelOptions
} from '@/lib/composer-models'

import { ChatGPTSignInCard } from './models-view/ChatGPTSignInCard'
import { ClaudeSubscriptionCard } from './models-view/ClaudeSubscriptionCard'
import { CursorSubscriptionCard } from './models-view/CursorSubscriptionCard'
import { GoogleSubscriptionCard } from './models-view/GoogleSubscriptionCard'
import { ModelsProfileDialog } from './models-view/models-profile-dialog'
import { ModelsProfilesSection } from './models-view/models-view-settings-profiles'
import { applyBackendDefaults } from './models-view/models-view-utils'
import { useModelsViewProfiles } from './models-view/use-models-view-profiles'
import { OpenCodeConnectCard } from './models-view/OpenCodeConnectCard'
import { GrokSubscriptionCard } from './models-view/GrokSubscriptionCard'
import { PROVIDERS_WITH_PLAN_CARD, ProviderKeyContext } from './models-view/ProviderKeyRow'
import { OnboardingModelCloudPanel } from './onboarding/onboarding-model-cloud-panel'
import { OnboardingModelDefaultPicker } from './onboarding/onboarding-model-default-picker'
import { LLM_API_KEY_ORDER } from './onboarding/onboarding-model-shared'

export function OnboardingModelStep({
  client
}: {
  client: LocalAgentClient
}) {
  const [localProfiles, setLocalProfiles] = useState<ModelProfile[]>([])
  const [integrations, setIntegrations] = useState<IntegrationSummary[]>([])
  const [loadingIntegrations, setLoadingIntegrations] = useState(true)

  const [selectedCloud, setSelectedCloud] = useState<string | null>(null)
  const [cloudKey, setCloudKey] = useState('')
  const [showCloudKey, setShowCloudKey] = useState(false)
  const [cloudBusy, setCloudBusy] = useState(false)
  const [cloudSaved, setCloudSaved] = useState(false)

  const [providerModelOptions, setProviderModelOptions] = useState<
    ComposerModelOption[]
  >([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [runtimeSettings, setRuntimeSettings] =
    useState<RuntimeSettings | null>(null)
  const [defaultBusy, setDefaultBusy] = useState(false)
  const [defaultSaved, setDefaultSaved] = useState(false)
  const [showDefaultPicker, setShowDefaultPicker] = useState(false)

  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const cloudProviders = useMemo(() => {
    const byKey = new Map(integrations.map(item => [item.key, item]))
    return LLM_API_KEY_ORDER.map(key => byKey.get(key)).filter(
      (item): item is IntegrationSummary => Boolean(item)
    )
  }, [integrations])
  const keyOnlyProviders = useMemo(
    () =>
      cloudProviders.filter(
        item => !(PROVIDERS_WITH_PLAN_CARD as readonly string[]).includes(item.key)
      ),
    [cloudProviders]
  )
  const providerKeys = useMemo(
    () => ({
      statusFor: (integrationKey: string) => {
        const item = integrations.find(entry => entry.key === integrationKey)
        if (!item) return null
        return item.configured ? ('connected' as const) : ('unset' as const)
      },
        open: (integrationKey: string) => {
        setSelectedCloud(integrationKey)
        setCloudKey('')
        setShowCloudKey(false)
        setCloudSaved(false)
        setShowDefaultPicker(false)
        setError(null)
        setNotice(null)
      }
    }),
    [integrations]
  )

  const selectedIntegration = cloudProviders.find(
    item => item.key === selectedCloud
  )

  // Set when the user connected via Sign in with ChatGPT rather than a key.
  const [chatGPTConnected, setChatGPTConnected] = useState(false)
  const CHATGPT_PROVIDER = 'openai-chatgpt'

  const refreshIntegrations = useCallback(async () => {
    setLoadingIntegrations(true)
    try {
      const next = await client.listIntegrations()
      setIntegrations(next)
    } catch {
      // Keep wizard usable if listing fails.
    } finally {
      setLoadingIntegrations(false)
    }
  }, [client])

  const loadProfiles = useCallback(async () => {
    try {
      setLocalProfiles(await client.listModelProfiles({ includeCloud: false }))
    } catch {
      setLocalProfiles([])
    }
  }, [client])

  useEffect(() => {
    void refreshIntegrations()
    void loadProfiles()
  }, [refreshIntegrations, loadProfiles])

  const profiles = useModelsViewProfiles({
    localProfiles,
    load: loadProfiles,
    setError,
    onCreateProfile: input => client.createModelProfile(input),
    onUpdateProfile: (profileId, input) => client.updateModelProfile(profileId, input),
    onDeleteProfile: profileId => client.deleteModelProfile(profileId),
    onProbeProfile: profileId => client.probeModelProfile(profileId),
    onDiscoverEndpoint: input => client.discoverModelEndpoint(input)
  })

  const loadProviderModels = useCallback(
    async (providerKey: string) => {
      setModelsLoading(true)
      try {
        const [models, runtime] = await Promise.all([
          client.listModels({
            enabledOnly: true,
            discover: true
          }),
          client.getRuntimeSettings().catch(() => null)
        ])
        // Composer picker, but only the just-verified provider — never the
        // full catalog of providers that still have no API key.
        const filtered = toComposerModelOptions(
          models.filter(
            item =>
              item.source === 'cloud' &&
              String(item.provider || '')
                .trim()
                .toLowerCase() === providerKey.toLowerCase()
          )
        )
        setProviderModelOptions(filtered)
        if (runtime) {
          const nextModel =
            filtered.find(item => item.model === runtime.model)?.model ||
            filtered[0]?.model ||
            runtime.model
          setRuntimeSettings({
            ...runtime,
            provider: providerKey,
            model: nextModel
          })
        } else if (filtered[0]) {
          setRuntimeSettings({
            provider: providerKey,
            model: filtered[0].model,
            openaiBaseUrl: null,
            agentProfile: 'default',
            toolMode: 'default',
            recursionLimit: 100_000,
            maxSdkTurns: 500,
            groupToolTraces: true,
            toolTraceDetailLimit: 0,
            backgroundWatchTimeoutS: 7200,
            interruptDrainTimeoutS: 10,
            parallelMaxThreads: 5,
            toolHealthEnabled: true,
            toolHealthFailThreshold: 2,
            toolHealthSuppressSeconds: 900
          })
        }
      } catch {
        setProviderModelOptions([])
      } finally {
        setModelsLoading(false)
      }
    },
    [client]
  )

  const saveCloud = async () => {
    if (!selectedIntegration) {
      setError('Pick a cloud provider.')
      return
    }
    const envVar =
      selectedIntegration.fields.find(field => field.isSecret)?.envVar ||
      selectedIntegration.envVar
    const value = cloudKey.trim()
    if (!value && !selectedIntegration.configured) {
      setError(`Paste a ${selectedIntegration.name} API key.`)
      return
    }
    setError(null)
    setNotice(null)
    setCloudBusy(true)
    setShowDefaultPicker(false)
    setDefaultSaved(false)
    try {
      if (value) {
        await client.updateIntegration(selectedIntegration.key, {
          [envVar]: value
        })
        setCloudKey('')
      }
      const result = await client.validateIntegration(selectedIntegration.key)
      if (!result.ok) {
        setCloudSaved(false)
        setError(
          result.message ||
            `${selectedIntegration.name} key did not work. Check the key and try again.`
        )
        return
      }
      await client.updateRuntimeSettings({
        provider: selectedIntegration.key
      })
      setCloudSaved(true)
      setNotice(`${selectedIntegration.name} key verified.`)
      await refreshIntegrations()
      setShowDefaultPicker(true)
      await loadProviderModels(selectedIntegration.key)
    } catch (err) {
      setCloudSaved(false)
      setError(err instanceof Error ? err.message : 'Could not save API key.')
    } finally {
      setCloudBusy(false)
    }
  }

  const onChatGPTConnected = async () => {
    setError(null)
    setNotice(null)
    setSelectedCloud(null)
    setCloudKey('')
    setCloudSaved(false)
    setDefaultSaved(false)
    setChatGPTConnected(true)
    try {
      await client.updateRuntimeSettings({ provider: CHATGPT_PROVIDER })
      setNotice('ChatGPT connected. Pick a default model below.')
      await refreshIntegrations()
      setShowDefaultPicker(true)
      await loadProviderModels(CHATGPT_PROVIDER)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'ChatGPT connected, but the models could not be loaded.'
      )
    }
  }

  const onChatGPTDisconnected = async () => {
    setChatGPTConnected(false)
    setShowDefaultPicker(false)
    setProviderModelOptions([])
    setNotice('ChatGPT disconnected.')
  }

  const selectDefaultModel = async (
    provider: string,
    model: string,
    _profileId?: string | null
  ) => {
    setDefaultBusy(true)
    setError(null)
    try {
      const next = await client.updateRuntimeSettings({
        provider,
        model
      })
      setRuntimeSettings(next)
      setDefaultSaved(true)
      setNotice(
        `${model} will start your first chat. You can change it anytime.`
      )
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not set default model.'
      )
    } finally {
      setDefaultBusy(false)
    }
  }

  const onPlanConnected = async (provider: string, label: string) => {
    setError(null)
    setSelectedCloud(null)
    setChatGPTConnected(provider === CHATGPT_PROVIDER)
    try {
      await client.updateRuntimeSettings({ provider })
      setNotice(`${label} connected. Pick a default model below.`)
      setShowDefaultPicker(true)
      await loadProviderModels(provider)
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Connected, but the models could not be loaded.'
      )
    }
  }

  const llamaRuntime = {
    load: () => client.llamaRuntimeStatus(),
    ensure: () => client.llamaRuntimeEnsure(),
    catalog: (query?: string) => client.llamaRuntimeCatalog(query),
    install: (repo: string, quant?: string | null) =>
      client.llamaRuntimeInstall(repo, quant ?? undefined),
    remove: (modelId: string) => client.llamaRuntimeRemove(modelId),
    loadModel: (modelId: string) => client.llamaRuntimeLoad(modelId),
    unloadModel: (modelId: string) => client.llamaRuntimeUnload(modelId),
    update: () => client.llamaRuntimeUpdate()
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
          <div>
            <h3 className="text-base font-semibold">Cloud</h3>
            <p className="text-muted-foreground mt-1 text-sm">
              Sign in with a plan you already pay for, or add an API key.
            </p>
          </div>
          <ProviderKeyContext.Provider value={providerKeys}>
            <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2">
              <ChatGPTSignInCard
                client={client}
                onConnected={onChatGPTConnected}
                onDisconnected={onChatGPTDisconnected}
              />
              <ClaudeSubscriptionCard client={client} layout="row" />
              <GoogleSubscriptionCard
                client={client}
                onChanged={() => void onPlanConnected('google-plan', 'Google')}
              />
              <GrokSubscriptionCard
                client={client}
                onChanged={() => void onPlanConnected('grok-plan', 'Grok')}
              />
              <OpenCodeConnectCard
                client={client}
                onChanged={() => void onPlanConnected('opencode-plan', 'OpenCode')}
              />
              <CursorSubscriptionCard
                client={client}
                onChanged={() => void onPlanConnected('cursor-plan', 'Cursor')}
              />
              {keyOnlyProviders.map(item => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => providerKeys.open(item.key)}
                  className="hover:bg-muted/40 flex h-[4.75rem] items-center gap-3 rounded-xl border px-2.5 text-left transition-colors"
                >
                  <span className="bg-muted/60 grid size-8 shrink-0 place-items-center rounded-full">
                    <IntegrationIcon integration={item} size="sm" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.name}</span>
                    <span
                      className={
                        item.configured
                          ? 'text-xs font-medium text-emerald-600 dark:text-emerald-400'
                          : 'text-muted-foreground block text-xs'
                      }
                    >
                      {item.configured ? 'Connected' : 'Not set up'}
                    </span>
                  </span>
                  <ChevronRight className="text-muted-foreground size-4 shrink-0" />
                </button>
              ))}
            </div>
          </ProviderKeyContext.Provider>
      </div>
          <OnboardingModelCloudPanel
            showGrid={false}
            loadingIntegrations={loadingIntegrations}
            cloudProviders={cloudProviders}
            selectedCloud={selectedCloud}
            selectedIntegration={selectedIntegration}
            cloudKey={cloudKey}
            showCloudKey={showCloudKey}
            cloudBusy={cloudBusy}
            cloudSaved={cloudSaved}
            onSelectProvider={key => {
              setSelectedCloud(key)
              setCloudKey('')
              setShowCloudKey(false)
              setCloudSaved(false)
              setShowDefaultPicker(false)
              setDefaultSaved(false)
              setProviderModelOptions([])
              setChatGPTConnected(false)
              setError(null)
              setNotice(null)
            }}
            onCloudKeyChange={value => {
              setCloudKey(value)
              setCloudSaved(false)
              setShowDefaultPicker(false)
            }}
            onToggleShowKey={() => setShowCloudKey(open => !open)}
            onSave={() => void saveCloud()}
            onDismiss={() => setSelectedCloud(null)}
          />
          {showDefaultPicker && (selectedIntegration || chatGPTConnected) ? (
            <OnboardingModelDefaultPicker
              providerName={
                chatGPTConnected
                  ? 'ChatGPT plan'
                  : selectedIntegration?.name || 'this provider'
              }
              modelOptions={providerModelOptions}
              runtimeSettings={runtimeSettings}
              loading={modelsLoading}
              saving={defaultBusy}
              saved={defaultSaved}
              onModelSelect={selectDefaultModel}
            />
          ) : null}
      <ModelsProfilesSection
        open
        localProfiles={localProfiles}
        probeStatusById={profiles.probeStatusById}
        onOpenChange={() => undefined}
        onOpenCreate={profiles.openCreate}
        onOpenEdit={profiles.openEdit}
        llamaRuntime={llamaRuntime}
        onUseLlamaModel={modelId => void profiles.saveProfile(modelId)}
      />
      <ModelsProfileDialog
        open={profiles.dialogOpen}
        editing={profiles.editing}
        form={profiles.form}
        selectedBackend={profiles.selectedBackend}
        savingProfile={profiles.savingProfile}
        discovering={profiles.discovering}
        testingProfile={profiles.testingProfile}
        testResult={profiles.testResult}
        discoveredModels={profiles.discoveredModels}
        discoverSource={profiles.discoverSource}
        discoverError={profiles.discoverError}
        showProfileApiKey={profiles.showProfileApiKey}
        onOpenChange={open => {
          profiles.setDialogOpen(open)
          if (!open) {
            profiles.resetDiscoverState()
            profiles.resetProfileDialogSecrets()
          }
        }}
        onFormChange={profiles.setForm}
        onBackendChange={backend => {
          profiles.setForm(prev => applyBackendDefaults(backend, prev))
          profiles.resetDiscoverState()
        }}
        onDiscoverModels={() => void profiles.discoverModels()}
        onTestProfile={() => void profiles.testProfile()}
        onSaveProfile={() => void profiles.saveProfile()}
        onRemoveProfile={profile => void profiles.removeProfile(profile)}
        onShowProfileApiKeyChange={profiles.setShowProfileApiKey}
        onResetDiscoverState={profiles.resetDiscoverState}
        llamaRuntime={llamaRuntime}
        onUseLlamaModel={modelId => void profiles.saveProfile(modelId)}
      />

      {error ? <p className="text-destructive text-sm">{error}</p> : null}
      {notice ? <p className="text-muted-foreground text-sm">{notice}</p> : null}
    </div>
  )
}
