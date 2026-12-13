import type { TranscriptTool } from '@/components/agents/ToolCard'
import {
  TOOL_RUN_VISIBLE_COUNT,
  type TranscriptEntry
} from '@/components/agents/transcript'

export type ChatTimelineItem =
  | {
      kind: 'entry'
      key: string
      entry: TranscriptEntry
    }
  | {
      kind: 'tool_run'
      key: string
      tools: TranscriptTool[]
    }

function normalizeToolName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/_/g, '.')
}

/** Collapse consecutive same-name tools into a single expandable group. */
export function groupConsecutiveSameNameTools(
  tools: TranscriptTool[]
): Array<TranscriptTool | TranscriptTool[]> {
  const groups: Array<TranscriptTool | TranscriptTool[]> = []
  let cursor = 0
  while (cursor < tools.length) {
    const first = tools[cursor]
    const name = normalizeToolName(first.name)
    const batch: TranscriptTool[] = [first]
    cursor += 1
    while (
      cursor < tools.length &&
      normalizeToolName(tools[cursor].name) === name
    ) {
      batch.push(tools[cursor])
      cursor += 1
    }
    if (batch.length > TOOL_RUN_VISIBLE_COUNT) {
      groups.push(batch)
    } else {
      groups.push(batch[0])
    }
  }
  return groups
}

/**
 * The timeline is rebuilt from scratch on every change, so entries are new
 * objects each time. Two entries are the same row when every field is.
 */
function sameEntry(a: TranscriptEntry, b: TranscriptEntry): boolean {
  if (a === b) return true
  const left = a as Record<string, unknown>
  const right = b as Record<string, unknown>
  const keys = Object.keys(left)
  if (keys.length !== Object.keys(right).length) return false
  return keys.every(key => Object.is(left[key], right[key]))
}

/**
 * Return `prev`'s item object wherever `next` is structurally identical, so
 * `memo(ChatTranscriptTimelineItem)` sees a stable prop and skips the render.
 * A streaming token only touches `liveDelta`; tool/todo events rebuild the
 * whole list, and without this every message re-rendered its markdown.
 */
export function reuseTimelineItems(
  prev: ChatTimelineItem[],
  next: ChatTimelineItem[]
): ChatTimelineItem[] {
  if (prev === next) return prev
  const prevByKey = new Map(prev.map(item => [item.key, item]))
  let reusedAll = prev.length === next.length
  const merged = next.map((item, index) => {
    const before = prevByKey.get(item.key)
    if (!before || before.kind !== item.kind) {
      reusedAll = false
      return item
    }
    let same = false
    if (item.kind === 'entry' && before.kind === 'entry') {
      same = sameEntry(before.entry, item.entry)
    } else if (item.kind === 'tool_run' && before.kind === 'tool_run') {
      same =
        before.tools.length === item.tools.length &&
        before.tools.every((tool, i) => tool === item.tools[i])
    }
    if (!same || prev[index] !== before) reusedAll = false
    // Older rows loaded above shift every index; the rows are still reused.
    return same ? before : item
  })
  return reusedAll ? prev : merged
}

export function buildChatTimelineItems(
  conversationTimeline: TranscriptEntry[]
): ChatTimelineItem[] {
  const items: ChatTimelineItem[] = []
  let cursor = 0
  while (cursor < conversationTimeline.length) {
    const entry = conversationTimeline[cursor]
    if (entry.kind !== 'tool') {
      // Every non-tool kind is covered below, so no positional fallback is
      // needed — TypeScript narrows the last branch to `never`.
      const stableKey =
        entry.kind === 'message' || entry.kind === 'thought'
          ? `${entry.kind}-${entry.message.id}`
          : `${entry.kind}-${entry.messageId}`
      items.push({
        kind: 'entry',
        key: stableKey,
        entry
      })
      cursor += 1
      continue
    }
    const firstTool = entry.tool
    const sameName = normalizeToolName(firstTool.name)
    const runTools: TranscriptTool[] = [firstTool]
    cursor += 1
    while (cursor < conversationTimeline.length) {
      const next = conversationTimeline[cursor]
      if (next.kind !== 'tool') break
      if (normalizeToolName(next.tool.name) !== sameName) break
      runTools.push(next.tool)
      cursor += 1
    }
    if (runTools.length > TOOL_RUN_VISIBLE_COUNT) {
      const runKey = runTools.map(tool => tool.id).join('-')
      items.push({
        kind: 'tool_run',
        key: `tool-run-${runKey || cursor}`,
        tools: runTools
      })
    } else {
      for (const tool of runTools) {
        items.push({
          kind: 'entry',
          key: `tool-${tool.id}`,
          entry: { kind: 'tool', tool }
        })
      }
    }
  }
  return items
}
