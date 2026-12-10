import { useLocation } from 'react-router-dom'

import { navigateBack } from '@/lib/navigate-back'

import { McpDetailView, McpView } from './dashboard-main-views-lazy'
import type { DashboardMainViewsProps } from './dashboard-main-views-types'
import { McpAddPage } from './mcp-view/mcp-add-page'
import { useMcpInstallLink } from './mcp-view/use-mcp-install-link'

export function DashboardMainMcpPanel({
  client,
  navigate,
  mcpServers,
  mcpCatalog,
  mcpCatalogLoading,
  mcpCatalogDetailId,
  mcpServerDetailId,
  mcpDetailCatalogEntry,
  mcpDetailServer,
  isMcpDetail,
  loadMcpServers,
  refreshMcp,
  loadIntegrations
}: Pick<
  DashboardMainViewsProps,
  | 'client'
  | 'navigate'
  | 'mcpServers'
  | 'mcpCatalog'
  | 'mcpCatalogLoading'
  | 'mcpCatalogDetailId'
  | 'mcpServerDetailId'
  | 'mcpDetailCatalogEntry'
  | 'mcpDetailServer'
  | 'isMcpDetail'
  | 'loadMcpServers'
  | 'refreshMcp'
  | 'loadIntegrations'
>) {
  const { pathname } = useLocation()
  const addingMcp = pathname === '/dashboard/mcp/new'
  useMcpInstallLink(client, !isMcpDetail && !addingMcp, async () => {
    await loadMcpServers()
  })

  if (addingMcp) {
    return (
      <McpAddPage
        onCreate={async input => {
          await client.createMcpServer(input)
          await loadMcpServers()
        }}
        onDone={name => navigate(`/dashboard/mcp?added=${encodeURIComponent(name)}`)}
        onBack={() => navigate('/dashboard/mcp')}
      />
    )
  }

  if (isMcpDetail) {
    return (
      <McpDetailView
        kind={mcpCatalogDetailId ? 'catalog' : 'server'}
        catalogEntry={mcpDetailCatalogEntry}
        server={mcpDetailServer}
        onBack={() => navigateBack(navigate, '/dashboard/mcp')}
        onLoadTools={async () => {
          if (mcpCatalogDetailId) {
            return client.validateMcpCatalog(mcpCatalogDetailId)
          }
          if (mcpServerDetailId) {
            return client.validateMcpServer(mcpServerDetailId)
          }
          return {
            ok: false,
            toolCount: 0,
            message: 'MCP not found',
            tools: [],
            toolDetails: []
          }
        }}
        onToggleEnabled={
          mcpCatalogDetailId && mcpDetailCatalogEntry
            ? async enabled => {
                await client.setMcpCatalogEnabled(mcpCatalogDetailId, enabled)
                await refreshMcp()
              }
            : mcpServerDetailId
              ? async enabled => {
                  await client.updateMcpServer(mcpServerDetailId, {
                    enabled
                  })
                  await loadMcpServers()
                }
              : undefined
        }
        onConnectCatalog={
          mcpCatalogDetailId
            ? async input => {
                const result = await client.connectMcpCatalog(
                  mcpCatalogDetailId,
                  input
                )
                await refreshMcp()
                await loadIntegrations()
                return result
              }
            : undefined
        }
        onDisconnectCatalog={
          mcpCatalogDetailId
            ? async () => {
                const result =
                  await client.disconnectMcpCatalog(mcpCatalogDetailId)
                await refreshMcp()
                await loadIntegrations()
                return result
              }
            : undefined
        }
        onRefreshMeta={async () => {
          await refreshMcp()
          await loadIntegrations()
        }}
        onRevealStoredSecret={async key => {
          const revealed = await client.revealIntegrationSecret(key)
          return revealed.value || ''
        }}
        onValidateIntegration={key => client.validateIntegration(key)}
        onInstallLocal={
          mcpCatalogDetailId &&
          mcpDetailCatalogEntry?.transport === 'stdio' &&
          client.installMcpCatalog
            ? async (opts?: { force?: boolean }) => {
                await client.installMcpCatalog!(mcpCatalogDetailId, {
                  force: Boolean(opts?.force)
                })
                await refreshMcp()
                await loadIntegrations()
              }
            : undefined
        }
      />
    )
  }

  return (
    <McpView
      mcpServers={mcpServers}
      catalog={mcpCatalog}
      catalogLoading={mcpCatalogLoading}
      onRevealStoredSecret={async key => {
        const revealed = await client.revealIntegrationSecret(key)
        return revealed.value || ''
      }}
      onValidateIntegration={key => client.validateIntegration(key)}
      onDisconnectCatalog={async catalogId => {
        await client.disconnectMcpCatalog(catalogId)
        await refreshMcp()
        await loadIntegrations()
      }}
      onRefresh={refreshMcp}
      onConnectCatalog={async (catalogId, input) => {
        const result = await client.connectMcpCatalog(catalogId, input)
        await refreshMcp()
        await loadIntegrations()
        return result
      }}
      onToggleCatalog={async (entry, enabled) => {
        await client.setMcpCatalogEnabled(entry.id, enabled)
        await refreshMcp()
      }}
      onCreateMcp={async input => {
        await client.createMcpServer(input)
        await loadMcpServers()
      }}
      onDeleteMcp={async id => {
        await client.deleteMcpServer(id)
        await refreshMcp()
      }}
      onToggleCustom={async (id, enabled) => {
        await client.updateMcpServer(id, { enabled })
        await loadMcpServers()
      }}
      onConnectCustom={async (server, input) => {
        const result = await client.connectMcpServer(server.id, input)
        if (input.method === 'api_key' || !result.authorizeUrl) {
          await loadMcpServers()
        }
        return result
      }}
      onInstallCatalog={async catalogId => {
        await client.installMcpCatalog(catalogId)
        await refreshMcp()
      }}
      onResetFeaturedDefaults={
        client.resetFeaturedMcpDefaults
          ? async () => {
              const result = await client.resetFeaturedMcpDefaults!()
              await refreshMcp()
              return result
            }
          : undefined
      }
      onOpenCatalog={entry =>
        navigate(`/dashboard/mcp/catalog/${encodeURIComponent(entry.id)}`)
      }
      onAddCustom={() => navigate('/dashboard/mcp/new')}
      onOpenServer={server => {
        if (server.catalogId) {
          navigate(
            `/dashboard/mcp/catalog/${encodeURIComponent(server.catalogId)}`
          )
          return
        }
        navigate(`/dashboard/mcp/server/${encodeURIComponent(server.id)}`)
      }}
      onLoadMcpJson={async () => {
        const result = await client.getMcpJsonConfig()
        return {
          path: result.path,
          document: result.document
        }
      }}
      onSaveMcpJson={async document => {
        await client.putMcpJsonConfig(document)
        await loadMcpServers()
      }}
    />
  )
}
