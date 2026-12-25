import type { TerminalSession } from '@sandwalk/agent-ui-core'

/** Agent command terminals use this slot key prefix. */
export const AGENT_TERMINAL_SLOT_PREFIX = 'agent:'

export const OPEN_AGENT_TERMINAL_EVENT = 'sandwalk:open-agent-terminal'
export const ADD_TERMINAL_TO_CHAT_EVENT = 'sandwalk:add-terminal-to-chat'

export type OpenAgentTerminalDetail = {
  sessionId: string
  terminalId: string
  command?: string
  background?: boolean
}

export type AddTerminalToChatDetail = {
  text: string
  terminalId?: string
}

export function isAgentTerminal(
  terminal: Pick<TerminalSession, 'slotKey'> | null | undefined
): boolean {
  return Boolean(terminal?.slotKey?.startsWith(AGENT_TERMINAL_SLOT_PREFIX))
}

export function agentTerminalsForChat(
  terminals: TerminalSession[],
  sessionId: string | null | undefined
): TerminalSession[] {
  if (!sessionId) return []
  return terminals.filter(
    terminal =>
      isAgentTerminal(terminal) && terminal.originChatId === sessionId
  )
}

export function terminalIdFromToolResult(result: unknown): string | null {
  if (!result) return null
  if (typeof result === 'string') {
    const match = /term_[a-f0-9]+/i.exec(result)
    return match?.[0] ?? null
  }
  if (typeof result === 'object') {
    const row = result as { terminal_id?: unknown; terminalId?: unknown }
    const id = row.terminalId ?? row.terminal_id
    return typeof id === 'string' && id.startsWith('term_') ? id : null
  }
  return null
}

export function requestOpenAgentTerminal(detail: OpenAgentTerminalDetail) {
  window.dispatchEvent(
    new CustomEvent<OpenAgentTerminalDetail>(OPEN_AGENT_TERMINAL_EVENT, {
      detail
    })
  )
}

export function requestAddTerminalToChat(detail: AddTerminalToChatDetail) {
  window.dispatchEvent(
    new CustomEvent<AddTerminalToChatDetail>(ADD_TERMINAL_TO_CHAT_EVENT, {
      detail
    })
  )
}
