import type { LocalAgentClient } from '@sandwalk/agent-local-client'
import type { McpServer } from '@sandwalk/agent-ui-core'
import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'

import { parseMcpInstallLink } from './mcp-install-link'
import { openMcpOAuthBrowser } from './mcp-oauth-browser'

const FASTFOLD = {
  name: 'Fastfold',
  url: 'https://mcp.fastfold.ai'
}

/** Add the server from a deep link, then start OAuth. */
export function useMcpInstallLink(
  client: LocalAgentClient,
  active: boolean,
  onChanged?: () => Promise<void>
) {
  const [params, setParams] = useSearchParams()
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const started = useRef(false)

  useEffect(() => {
    if (!active || started.current) return
    const fromPath = pathname === '/dashboard/mcp/install'
    const request = fromPath ? FASTFOLD : parseMcpInstallLink(params.toString())
    if (!request) return
    started.current = true
    if (!fromPath) {
      const next = new URLSearchParams(params)
      next.delete('install')
      next.delete('name')
      next.delete('url')
      setParams(next, { replace: true })
    }

    void (async () => {
      try {
        const listed = await client.listMcpServers()
        const wanted = request.url.replace(/\/$/, '')
        let server = listed.find(item => (item.url || '').replace(/\/$/, '') === wanted)
        if (!server) {
          server = await client.createMcpServer(newServer(request.name, request.url))
        }
        await onChanged?.()
        if (fromPath) navigate('/dashboard/mcp', { replace: true })
        if (server.enabled && (server.toolCount ?? 0) > 0) {
          toast.success(`${request.name} is already connected`)
          return
        }
        const result = await client.connectMcpServer(server.id, { method: 'oauth' })
        await onChanged?.()
        if (result.authorizeUrl) {
          const serverId = server.id
          await openMcpOAuthBrowser(result.authorizeUrl, async () => {
            const again = await client.listMcpServers()
            const current =
              again.find(item => item.id === serverId) ||
              again.find(item => (item.url || '').replace(/\/$/, '') === wanted)
            const connected = Boolean(
              current?.enabled &&
                current.headersConfigured &&
                typeof current.toolCount === 'number'
            )
            if (!connected) return false
            await onChanged?.()
            toast.success(`${request.name} connected`, {
              description: `${current?.toolCount ?? 0} tools`
            })
            return true
          })
          toast.message('Complete sign-in in your browser…', { description: request.name })
          return
        }
        if (!result.ok) toast.error(result.message || 'Could not connect')
        else toast.success(`Added ${request.name}`)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : 'Could not add the server')
      }
    })()
  }, [active, client, navigate, onChanged, params, pathname, setParams])
}

function newServer(name: string, url: string): Omit<McpServer, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name,
    transport: 'streamable_http',
    command: null,
    args: [],
    url,
    enabled: false,
    description: null,
    oauthClientId: null,
    oauthServerUrl: null,
    oauthScopes: null,
    headersHelperCommand: null,
    headers: null
  }
}
