/** Coding surface is opt-in until the wave is turned on. */
export function codingFeaturesEnabled(
  capabilities?: { codingFeatures?: boolean } | null
): boolean {
  if (capabilities?.codingFeatures) return true
  if (typeof localStorage === 'undefined') return false
  return localStorage.getItem('sandwalk.codingFeatures') === '1'
}

export function parseUnifiedDiff(diff: string): Array<{
  path: string
  lines: Array<{ kind: 'add' | 'del' | 'ctx' | 'meta'; text: string }>
}> {
  const files: Array<{
    path: string
    lines: Array<{ kind: 'add' | 'del' | 'ctx' | 'meta'; text: string }>
  }> = []
  let current: (typeof files)[number] | null = null
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('diff --git ')) {
      const path = raw.split(' b/').pop() || raw
      current = { path, lines: [] }
      files.push(current)
      continue
    }
    if (!current) {
      current = { path: 'changes', lines: [] }
      files.push(current)
    }
    if (raw.startsWith('+++') || raw.startsWith('---') || raw.startsWith('@@') || raw.startsWith('index ')) {
      current.lines.push({ kind: 'meta', text: raw })
    } else if (raw.startsWith('+')) {
      current.lines.push({ kind: 'add', text: raw.slice(1) })
    } else if (raw.startsWith('-')) {
      current.lines.push({ kind: 'del', text: raw.slice(1) })
    } else {
      current.lines.push({ kind: 'ctx', text: raw.startsWith(' ') ? raw.slice(1) : raw })
    }
  }
  return files
}

export function isLocalhostUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  } catch {
    return false
  }
}
