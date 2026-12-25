import type { TranscriptTool } from '@/components/agents/ToolCard'

/**
 * One plain line per tool call in the chat, the way a coding agent reports
 * its work: "Read repo.py L1-131", "Grepped createSession in src",
 * "Edited repositories.py +171", "Ran Repository tests".
 */
export type ToolActivityKind =
  | 'read'
  | 'edit'
  | 'search'
  | 'list'
  | 'run'
  | 'fetch'
  | 'other'

export type ToolActivity = {
  kind: ToolActivityKind
  /** Past tense when done, "-ing" while running: "Read" / "Reading". */
  verb: string
  /** What it acted on: a file name, a pattern, a command. */
  target: string
  /** Extra context after the target: "L1-131", "in src". */
  detail: string
  added: number
  removed: number
  /** Full path when the call is about one file. */
  path: string | null
}

type Args = Record<string, unknown>

function asArgs(value: unknown): Args {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return value as Args
  }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value) as unknown
      if (parsed && typeof parsed === 'object') return parsed as Args
    } catch {
      return { input: value }
    }
  }
  return {}
}

function text(args: Args, ...keys: string[]): string {
  for (const key of keys) {
    const value = args[key]
    if (typeof value === 'string' && value.trim()) return value.trim()
    if (typeof value === 'number') return String(value)
  }
  return ''
}

function baseName(path: string): string {
  const clean = path.replace(/[\\/]+$/, '')
  return clean.split(/[\\/]/).pop() || clean
}

function clip(value: string, max = 72): string {
  const oneLine = value.replace(/\s+/g, ' ').trim()
  return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine
}

function countLines(value: unknown): number {
  if (typeof value !== 'string' || !value) return 0
  return value.replace(/\n$/, '').split('\n').length
}

/** Lines added and removed by an edit, from its arguments. */
export function editCounts(args: Args): { added: number; removed: number } {
  const oldText = args.old_string ?? args.old_str ?? args.oldText
  const newText = args.new_string ?? args.new_str ?? args.newText
  if (typeof oldText === 'string' || typeof newText === 'string') {
    return { added: countLines(newText), removed: countLines(oldText) }
  }
  const edits = args.edits
  if (Array.isArray(edits)) {
    return edits.reduce(
      (sum, edit) => {
        const counts = editCounts(asArgs(edit))
        return {
          added: sum.added + counts.added,
          removed: sum.removed + counts.removed
        }
      },
      { added: 0, removed: 0 }
    )
  }
  const content = args.content ?? args.contents ?? args.text
  if (typeof content === 'string') return { added: countLines(content), removed: 0 }
  const patch = args.patch ?? args.diff ?? args.input
  if (typeof patch === 'string' && /^(\+\+\+|@@|\*\*\* )/m.test(patch)) {
    let added = 0
    let removed = 0
    for (const line of patch.split('\n')) {
      if (line.startsWith('+') && !line.startsWith('+++')) added += 1
      else if (line.startsWith('-') && !line.startsWith('---')) removed += 1
    }
    return { added, removed }
  }
  return { added: 0, removed: 0 }
}

function readDetail(args: Args): string {
  const offset = Number(args.offset ?? args.start_line ?? args.startLine)
  const limit = Number(args.limit ?? args.line_count)
  const end = Number(args.end_line ?? args.endLine)
  if (Number.isFinite(offset) && offset > 0) {
    if (Number.isFinite(end) && end >= offset) return `L${offset}-${end}`
    if (Number.isFinite(limit) && limit > 0) return `L${offset}-${offset + limit - 1}`
    return `from L${offset}`
  }
  if (Number.isFinite(limit) && limit > 0) return `L1-${limit}`
  return ''
}

const VERBS: Record<ToolActivityKind, [doing: string, done: string]> = {
  read: ['Reading', 'Read'],
  edit: ['Editing', 'Edited'],
  search: ['Searching', 'Searched'],
  list: ['Exploring', 'Explored'],
  run: ['Running', 'Ran'],
  fetch: ['Fetching', 'Fetched'],
  other: ['Using', 'Used']
}

function classify(name: string): ToolActivityKind {
  const n = name.toLowerCase()
  if (/(^|[._-])(read|read_file|view|cat|open_file)s?$/.test(n) || n.includes('read_file')) return 'read'
  if (/(write|edit|patch|create_file|replace|apply)/.test(n)) return 'edit'
  if (/(grep|search|find|glob|(^|[._-])rg$)/.test(n) && !n.includes('web')) return 'search'
  if (/(^|[._-])(ls|list|list_dir|glob|tree)s?$/.test(n) || n.includes('list_dir')) return 'list'
  if (/(execute|shell|bash|command|terminal|run_command)/.test(n)) return 'run'
  if (/(fetch|http|browse|web)/.test(n)) return 'fetch'
  return 'other'
}

export function describeTool(tool: TranscriptTool): ToolActivity {
  const args = asArgs(tool.args)
  const kind = classify(tool.name || '')
  const running = tool.status === 'pending'
  let [doing, done] = VERBS[kind]
  let target = ''
  let detail = ''
  let path: string | null = null
  let added = 0
  let removed = 0

  const filePath = text(args, 'path', 'file_path', 'filePath', 'file', 'filename', 'target_file')

  switch (kind) {
    case 'read':
      path = filePath || null
      target = filePath ? baseName(filePath) : tool.name
      detail = readDetail(args)
      break
    case 'edit': {
      path = filePath || null
      target = filePath ? baseName(filePath) : tool.name
      const counts = editCounts(args)
      added = counts.added
      removed = counts.removed
      const n = (tool.name || '').toLowerCase()
      if (/write|create/.test(n) && !removed) [doing, done] = ['Writing', 'Wrote']
      break
    }
    case 'search': {
      const pattern = text(args, 'pattern', 'query', 'regex', 'q', 'glob_pattern')
      const where = text(args, 'path', 'dir', 'directory', 'include', 'glob')
      // A glob finds files by name; grep searches their contents.
      if (/glob/.test((tool.name || '').toLowerCase())) {
        [doing, done] = ['Finding', 'Found']
      } else {
        [doing, done] = ['Grepping', 'Grepped']
      }
      target = pattern ? clip(pattern, 48) : tool.name
      detail = where && where !== '.' ? `in ${clip(where, 40)}` : ''
      break
    }
    case 'list':
      target = filePath ? clip(filePath, 48) : text(args, 'pattern') || 'files'
      break
    case 'run': {
      const command = text(args, 'command', 'cmd', 'script', 'code')
      const description = text(args, 'description', 'title')
      target = description || (command ? clip(command) : tool.name)
      break
    }
    case 'fetch':
      target = clip(text(args, 'url', 'query', 'uri') || tool.name)
      break
    default:
      target = tool.name
      detail = clip(
        text(args, 'query', 'path', 'name', 'title', 'description', 'input'),
        56
      )
  }

  return {
    kind,
    verb: running ? doing : done,
    target,
    detail,
    added,
    removed,
    path
  }
}

/** "Editing 7 files, explored 15 files, 6 searches, ran 13 commands". */
export function summarizeTools(tools: TranscriptTool[]): {
  text: string
  added: number
  removed: number
} {
  const counts: Record<ToolActivityKind, number> = {
    read: 0,
    edit: 0,
    search: 0,
    list: 0,
    run: 0,
    fetch: 0,
    other: 0
  }
  const edited = new Set<string>()
  const read = new Set<string>()
  let added = 0
  let removed = 0
  let running = false
  for (const tool of tools) {
    const activity = describeTool(tool)
    counts[activity.kind] += 1
    if (tool.status === 'pending') running = true
    if (activity.kind === 'edit') {
      edited.add(activity.path ?? tool.id)
      added += activity.added
      removed += activity.removed
    }
    if (activity.kind === 'read') read.add(activity.path ?? tool.id)
  }
  const plural = (n: number, one: string, many = `${one}s`) =>
    `${n} ${n === 1 ? one : many}`
  const parts: string[] = []
  if (edited.size) parts.push(`${running ? 'Editing' : 'Edited'} ${plural(edited.size, 'file')}`)
  if (read.size) parts.push(`read ${plural(read.size, 'file')}`)
  if (counts.list) parts.push(`explored ${plural(counts.list, 'folder')}`)
  if (counts.search) parts.push(plural(counts.search, 'search', 'searches'))
  if (counts.run) parts.push(`ran ${plural(counts.run, 'command')}`)
  if (counts.fetch) parts.push(plural(counts.fetch, 'fetch', 'fetches'))
  if (counts.other) parts.push(plural(counts.other, 'tool call'))
  const sentence = parts.join(', ')
  return {
    text: sentence ? sentence[0].toUpperCase() + sentence.slice(1) : '',
    added,
    removed
  }
}
