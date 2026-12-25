import { describe, expect, it } from 'vitest'

import type { TranscriptTool } from '@/components/agents/ToolCard'
import { describeTool, editCounts, summarizeTools } from '@/lib/tool-activity'

let next = 0
function tool(
  name: string,
  args: unknown,
  status: TranscriptTool['status'] = 'completed'
): TranscriptTool {
  next += 1
  return {
    id: `t${next}`,
    runId: 'r1',
    messageId: null,
    name,
    status,
    args,
    startedAt: '2026-12-23T10:00:00Z'
  }
}

describe('describeTool', () => {
  it('describes a read with its line range', () => {
    const activity = describeTool(
      tool('read_file', { path: 'cli/src/agent_server/git_service/repo.py', offset: 1, limit: 131 })
    )
    expect(activity).toMatchObject({
      verb: 'Read',
      target: 'repo.py',
      detail: 'L1-131',
      path: 'cli/src/agent_server/git_service/repo.py'
    })
  })

  it('uses the -ing verb while the call runs', () => {
    expect(describeTool(tool('read_file', { file_path: 'a.ts' }, 'pending')).verb).toBe('Reading')
  })

  it('counts the lines an edit replaces', () => {
    const activity = describeTool(
      tool('edit_file', {
        path: 'src/routes.py',
        old_string: 'a\nb\n',
        new_string: 'a\nb\nc\nd'
      })
    )
    expect(activity).toMatchObject({ verb: 'Edited', target: 'routes.py', added: 4, removed: 2 })
  })

  it('counts a written file as added lines and says Wrote', () => {
    const activity = describeTool(
      tool('files.write_file', { path: 'notes.md', content: 'one\ntwo\nthree' })
    )
    expect(activity).toMatchObject({ verb: 'Wrote', added: 3, removed: 0 })
  })

  it('describes grep and glob differently', () => {
    expect(
      describeTool(tool('grep', { pattern: 'createSession', path: 'src' }))
    ).toMatchObject({ verb: 'Grepped', target: 'createSession', detail: 'in src' })
    expect(describeTool(tool('glob', { pattern: '**/*.tsx' }))).toMatchObject({
      verb: 'Found',
      target: '**/*.tsx'
    })
  })

  it('prefers a command description, else the command itself', () => {
    expect(
      describeTool(tool('execute', { command: 'pytest -q', description: 'Repository tests' }))
    ).toMatchObject({ kind: 'run', verb: 'Ran', target: 'Repository tests' })
    expect(
      describeTool(tool('Bash', { command: 'git   status\n--short' })).target
    ).toBe('git status --short')
  })

  it('reads arguments given as JSON text', () => {
    expect(describeTool(tool('read_file', '{"path":"x/y.py"}')).target).toBe('y.py')
  })

  it('falls back to the tool name and its main argument', () => {
    expect(describeTool(tool('pubmed.search', { query: 'kinase inhibitors' }))).toMatchObject({
      kind: 'search',
      target: 'kinase inhibitors'
    })
    expect(describeTool(tool('memory.recall', { query: 'deadline' }))).toMatchObject({
      kind: 'other',
      verb: 'Used',
      target: 'memory.recall',
      detail: 'deadline'
    })
  })
})

describe('editCounts', () => {
  it('counts added and removed lines in a patch', () => {
    const patch = '--- a/x\n+++ b/x\n@@ -1,2 +1,2 @@\n-old\n+new\n+more\n same'
    expect(editCounts({ patch })).toEqual({ added: 2, removed: 1 })
  })

  it('adds up multi-part edits', () => {
    expect(
      editCounts({
        edits: [
          { old_string: 'a', new_string: 'b\nc' },
          { old_string: 'd\ne', new_string: 'f' }
        ]
      })
    ).toEqual({ added: 3, removed: 3 })
  })
})

describe('summarizeTools', () => {
  it('sums up a run of calls the way the chat shows it', () => {
    const summary = summarizeTools([
      tool('edit_file', { path: 'a.py', old_string: 'x', new_string: 'y\nz' }),
      tool('edit_file', { path: 'a.py', old_string: '', new_string: 'w' }),
      tool('read_file', { path: 'b.py' }),
      tool('grep', { pattern: 'x' }),
      tool('grep', { pattern: 'y' }),
      tool('execute', { command: 'ls' })
    ])
    expect(summary).toEqual({
      text: 'Edited 1 file, read 1 file, 2 searches, ran 1 command',
      added: 3,
      removed: 1
    })
  })

  it('says Editing while a call is still running', () => {
    expect(
      summarizeTools([tool('write_file', { path: 'a', content: 'x' }, 'pending')]).text
    ).toBe('Editing 1 file')
  })
})
