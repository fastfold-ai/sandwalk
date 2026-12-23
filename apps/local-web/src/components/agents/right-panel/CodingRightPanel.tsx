import type { LocalAgentClient } from '@sandwalk/agent-local-client'

import { BrowserPanel } from '@/components/agents/browser/BrowserPanel'
import { DiffPanel } from '@/components/agents/diff/DiffPanel'
import { Tabs } from '@/components/ui/tabs'

export type CodingPanelTab = 'diff' | 'browser'

export function CodingRightPanel({
  client,
  sessionId,
  tab,
  onTabChange,
  browserUrl,
  onQuote
}: {
  client: LocalAgentClient
  sessionId: string
  tab: CodingPanelTab
  onTabChange: (tab: CodingPanelTab) => void
  browserUrl?: string | null
  onQuote?: (text: string) => void
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <Tabs
        value={tab}
        onChange={value => onTabChange(value as CodingPanelTab)}
        items={[
          { id: 'diff', label: 'Diff' },
          { id: 'browser', label: 'Browser' }
        ]}
      />
      <div className="min-h-0 flex-1">
        {tab === 'diff' ? (
          <DiffPanel client={client} sessionId={sessionId} onQuote={onQuote} />
        ) : (
          <BrowserPanel client={client} initialUrl={browserUrl} />
        )}
      </div>
    </div>
  )
}
