import type { WorkspaceFile } from '@sandwalk/agent-ui-core'

export type FileTreeNode = {
  path: string
  name: string
  type: 'file' | 'directory'
  children: FileTreeNode[]
}

function parentPath(path: string): string {
  const parts = path.split('/').filter(Boolean)
  return parts.slice(0, -1).join('/')
}

function baseName(path: string): string {
  const parts = path.split('/').filter(Boolean)
  return parts[parts.length - 1] || path
}

/** Repository tree: folders first, then files, both A to Z. */
export function buildFileTree(entries: WorkspaceFile[]): FileTreeNode[] {
  const nodes = new Map<string, FileTreeNode>()

  const ensureDir = (path: string) => {
    if (!path || nodes.has(path)) return
    nodes.set(path, {
      path,
      name: baseName(path),
      type: 'directory',
      children: []
    })
    ensureDir(parentPath(path))
  }

  for (const entry of entries) {
    const path = entry.path.replace(/^\/+|\/+$/g, '')
    if (!path) continue
    if (entry.type === 'directory') {
      ensureDir(path)
      continue
    }
    ensureDir(parentPath(path))
    nodes.set(path, {
      path,
      name: entry.name || baseName(path),
      type: 'file',
      children: []
    })
  }

  const roots: FileTreeNode[] = []
  for (const node of nodes.values()) {
    const parent = parentPath(node.path)
    if (!parent) {
      roots.push(node)
      continue
    }
    const parentNode = nodes.get(parent)
    if (parentNode) parentNode.children.push(node)
    else roots.push(node)
  }

  const sortNodes = (list: FileTreeNode[]) => {
    list.sort((a, b) => {
      if (a.type !== b.type) return a.type === 'directory' ? -1 : 1
      return a.name.localeCompare(b.name)
    })
    for (const node of list) sortNodes(node.children)
  }
  sortNodes(roots)
  return roots
}

/** Keep a file when its path matches, and keep the folders above it. */
export function filterFileTree(
  nodes: FileTreeNode[],
  query: string
): FileTreeNode[] {
  const needle = query.trim().toLowerCase()
  if (!needle) return nodes
  const walk = (list: FileTreeNode[]): FileTreeNode[] => {
    const next: FileTreeNode[] = []
    for (const node of list) {
      const children = walk(node.children)
      const self = node.path.toLowerCase().includes(needle)
      if (!self && children.length === 0) continue
      next.push({ ...node, children: self ? node.children : children })
    }
    return next
  }
  return walk(nodes)
}

export function breadcrumbParts(
  repositoryName: string | null,
  filePath: string | null
): string[] {
  const parts = filePath ? filePath.split('/').filter(Boolean) : []
  // A scratch workspace folder is named with the session id. That id is
  // not a useful breadcrumb root.
  const root =
    repositoryName && !/^[0-9a-f]{8}-[0-9a-f-]{20,}$/i.test(repositoryName)
      ? repositoryName
      : null
  return root ? [root, ...parts] : parts
}
