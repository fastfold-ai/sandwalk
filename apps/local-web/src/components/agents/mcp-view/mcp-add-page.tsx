import type { McpServer } from '@sandwalk/agent-ui-core'
import { ArrowLeft } from 'lucide-react'

import { Button } from '@/components/ui/button'

import { McpCustomAddForm } from './mcp-custom-add-form'
import { useMcpCustomForm } from './use-mcp-custom-form'

export function McpAddPage({
  onCreate,
  onDone,
  onBack
}: {
  onCreate: (
    input: Omit<McpServer, 'id' | 'createdAt' | 'updatedAt'>
  ) => Promise<void>
  onDone: (name: string) => void
  onBack: () => void
}) {
  const form = useMcpCustomForm(onCreate)

  return (
    <div className="mx-auto w-full max-w-2xl space-y-6 px-4 pt-6 pb-8 md:px-6 md:pt-8">
      <div className="space-y-3">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="-ml-2 h-8 px-2"
          onClick={onBack}
        >
          <ArrowLeft className="size-3.5" />
          MCP servers
        </Button>
        <h2 className="text-2xl font-semibold">New MCP server</h2>
      </div>
      <McpCustomAddForm
        mcpMode={form.mcpMode}
        mcpName={form.mcpName}
        mcpTransport={form.mcpTransport}
        mcpTarget={form.mcpTarget}
        mcpDescription={form.mcpDescription}
        mcpAdvancedOpen={form.mcpAdvancedOpen}
        mcpOauthClientId={form.mcpOauthClientId}
        mcpOauthServerUrl={form.mcpOauthServerUrl}
        mcpOauthScopes={form.mcpOauthScopes}
        mcpHeadersHelper={form.mcpHeadersHelper}
        mcpHeaderRows={form.mcpHeaderRows}
        creatingCustom={form.creatingCustom}
        onMcpModeChange={form.setMcpMode}
        onMcpNameChange={form.setMcpName}
        onMcpTransportChange={form.setMcpTransport}
        onMcpTargetChange={form.setMcpTarget}
        onMcpDescriptionChange={form.setMcpDescription}
        onMcpAdvancedOpenChange={form.setMcpAdvancedOpen}
        onMcpOauthClientIdChange={form.setMcpOauthClientId}
        onMcpOauthServerUrlChange={form.setMcpOauthServerUrl}
        onMcpOauthScopesChange={form.setMcpOauthScopes}
        onMcpHeadersHelperChange={form.setMcpHeadersHelper}
        onMcpHeaderRowsChange={updater => form.setMcpHeaderRows(updater)}
        onSubmitCustomMcp={() => {
          void form.submitCustomMcp().then(name => {
            if (name) onDone(name)
          })
        }}
      />
    </div>
  )
}
