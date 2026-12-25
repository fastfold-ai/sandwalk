import { describe, expect, it } from 'vitest'

import {
  agentTerminalsForChat,
  isAgentTerminal,
  terminalIdFromToolResult
} from '@/lib/agent-terminals'

describe('agent terminals', () => {
  it('recognizes agent slot keys and chat membership', () => {
    expect(isAgentTerminal({ slotKey: 'agent:chat-1' })).toBe(true)
    expect(isAgentTerminal({ slotKey: null })).toBe(false)
    const rows = agentTerminalsForChat(
      [
        {
          id: 'term_a',
          originChatId: 'chat-1',
          slotKey: 'agent:chat-1'
        },
        {
          id: 'term_b',
          originChatId: 'chat-2',
          slotKey: 'agent:chat-2'
        },
        { id: 'term_c', originChatId: 'chat-1', slotKey: null }
      ] as never,
      'chat-1'
    )
    expect(rows.map(row => row.id)).toEqual(['term_a'])
  })

  it('reads a terminal id from a tool result', () => {
    expect(terminalIdFromToolResult({ terminal_id: 'term_abc123' })).toBe(
      'term_abc123'
    )
    expect(terminalIdFromToolResult('see term_deadbeef for logs')).toBe(
      'term_deadbeef'
    )
    expect(terminalIdFromToolResult(null)).toBeNull()
  })
})
