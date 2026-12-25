/**
 * Unified diffs split into files and hunks with line numbers, for the
 * Changes panel.
 */
export type DiffLine = {
  kind: 'add' | 'del' | 'ctx'
  text: string
  oldLine: number | null
  newLine: number | null
}

export type DiffHunk = {
  header: string
  lines: DiffLine[]
}

export type DiffFile = {
  path: string
  oldPath: string | null
  status: 'added' | 'deleted' | 'modified' | 'renamed'
  binary: boolean
  added: number
  removed: number
  hunks: DiffHunk[]
}

const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/

function stripPrefix(path: string): string {
  return path.replace(/^[ab]\//, '')
}

export function parseDiffFiles(diff: string): DiffFile[] {
  const files: DiffFile[] = []
  let file: DiffFile | null = null
  let hunk: DiffHunk | null = null
  let oldLine = 0
  let newLine = 0

  const startFile = (path: string): DiffFile => {
    const next: DiffFile = {
      path,
      oldPath: null,
      status: 'modified',
      binary: false,
      added: 0,
      removed: 0,
      hunks: []
    }
    files.push(next)
    hunk = null
    return next
  }

  const rows = diff.split('\n')
  if (rows[rows.length - 1] === '') rows.pop()
  for (const raw of rows) {
    if (raw.startsWith('diff --git ')) {
      const match = /^diff --git a\/(.*) b\/(.*)$/.exec(raw)
      file = startFile(match ? match[2] : raw.slice('diff --git '.length))
      continue
    }
    if (!file) {
      if (!raw.trim()) continue
      file = startFile('changes')
    }
    if (raw.startsWith('new file mode')) {
      file.status = 'added'
      continue
    }
    if (raw.startsWith('deleted file mode')) {
      file.status = 'deleted'
      continue
    }
    if (raw.startsWith('rename from ')) {
      file.status = 'renamed'
      file.oldPath = raw.slice('rename from '.length)
      continue
    }
    if (raw.startsWith('rename to ')) {
      file.path = raw.slice('rename to '.length)
      continue
    }
    if (raw.startsWith('Binary files') || raw.startsWith('GIT binary patch')) {
      file.binary = true
      continue
    }
    if (raw.startsWith('--- ')) {
      const path = raw.slice(4).trim()
      if (path === '/dev/null') file.status = 'added'
      continue
    }
    if (raw.startsWith('+++ ')) {
      const path = raw.slice(4).trim()
      if (path === '/dev/null') file.status = 'deleted'
      else if (file.path === 'changes') file.path = stripPrefix(path)
      continue
    }
    const header = HUNK.exec(raw)
    if (header) {
      oldLine = Number(header[1])
      newLine = Number(header[2])
      hunk = { header: raw, lines: [] }
      file.hunks.push(hunk)
      continue
    }
    if (!hunk) continue
    if (raw.startsWith('\\')) continue
    if (raw.startsWith('+')) {
      hunk.lines.push({ kind: 'add', text: raw.slice(1), oldLine: null, newLine })
      newLine += 1
      file.added += 1
    } else if (raw.startsWith('-')) {
      hunk.lines.push({ kind: 'del', text: raw.slice(1), oldLine, newLine: null })
      oldLine += 1
      file.removed += 1
    } else if (raw.startsWith(' ') || raw === '') {
      // Some tools drop the leading space of an empty context line.
      hunk.lines.push({
        kind: 'ctx',
        text: raw === '' ? '' : raw.slice(1),
        oldLine,
        newLine
      })
      oldLine += 1
      newLine += 1
    }
  }
  return files
}

export function diffTotals(files: DiffFile[]): { added: number; removed: number } {
  return files.reduce(
    (sum, file) => ({
      added: sum.added + file.added,
      removed: sum.removed + file.removed
    }),
    { added: 0, removed: 0 }
  )
}

/** `src/agent/routes.py` → `{ dir: 'src/agent/', name: 'routes.py' }`. */
export function splitPath(path: string): { dir: string; name: string } {
  const index = path.lastIndexOf('/')
  return index < 0
    ? { dir: '', name: path }
    : { dir: path.slice(0, index + 1), name: path.slice(index + 1) }
}
