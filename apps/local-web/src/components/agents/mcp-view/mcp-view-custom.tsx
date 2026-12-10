import type {
  ConnectMcpResult,
  McpCatalogEntry,
  McpServer
} from '@sandwalk/agent-ui-core'

import { McpCustomServerList } from './mcp-custom-server-list'

export function McpCustomSection({
  installedServers,
  catalogById,
  focusedMcpKey,
  onOpenServer,
  onOpenCatalog,
  onToggleCustom,
  onToggleCatalog,
  onDeleteMcp,
  onConnectCustom,
  onConnectCatalog,
  onRefresh,
  onRevealStoredSecret,
  onDisconnectCatalog,
  onValidateIntegration
}: {
  installedServers: McpServer[]
  catalogById: Map<string, McpCatalogEntry>
  focusedMcpKey: string | null
  onOpenServer?: (server: McpServer) => void
  onOpenCatalog?: (entry: McpCatalogEntry) => void
  onToggleCustom: (id: string, enabled: boolean) => void
  onToggleCatalog: (entry: McpCatalogEntry, enabled: boolean) => void
  onDeleteMcp: (id: string) => void
  onConnectCustom?: (
    server: McpServer,
    input: { method: 'oauth' | 'api_key'; apiKey?: string }
  ) => Promise<ConnectMcpResult>
  onConnectCatalog: (
    catalogId: string,
    input: { method: 'oauth' | 'api_key'; apiKey?: string }
  ) => Promise<ConnectMcpResult>
  onRefresh?: () => Promise<void>
  onRevealStoredSecret?: (integrationKey: string) => Promise<string>
  onDisconnectCatalog?: (catalogId: string) => Promise<void>
  onValidateIntegration?: (
    integrationKey: string
  ) => Promise<{ ok: boolean; message: string }>
}) {
  return (
    <section className="space-y-3">
      <McpCustomServerList
        installedServers={installedServers}
        catalogById={catalogById}
        focusedMcpKey={focusedMcpKey}
        onOpenServer={onOpenServer}
        onOpenCatalog={onOpenCatalog}
        onToggleCustom={onToggleCustom}
        onToggleCatalog={onToggleCatalog}
        onDeleteMcp={onDeleteMcp}
        onConnectCustom={onConnectCustom}
        onConnectCatalog={onConnectCatalog}
        onRefresh={onRefresh}
        onRevealStoredSecret={onRevealStoredSecret}
        onDisconnectCatalog={onDisconnectCatalog}
        onValidateIntegration={onValidateIntegration}
      />
    </section>
  )
}
