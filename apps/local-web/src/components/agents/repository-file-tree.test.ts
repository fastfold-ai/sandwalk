import type { WorkspaceFile } from '@sandwalk/agent-ui-core'
import { describe, expect, it } from 'vitest'

import {
  breadcrumbParts,
  buildFileTree,
  filterFileTree
} from '@/components/agents/repository-file-tree'

function entry(
  path: string,
  type: 'file' | 'directory' = 'file'
): WorkspaceFile {
  return {
    path,
    name: path.split('/').pop() || path,
    type,
    size: null,
    mtime: null
  }
}

describe('repository file tree', () => {
  it('nests files under their folders and sorts folders first', () => {
    const tree = buildFileTree([
      entry('src', 'directory'),
      entry('src/tools', 'directory'),
      entry('src/tools/claude.py'),
      entry('README.md'),
      entry('src/tools/cli.py')
    ])
    expect(tree.map(node => node.name)).toEqual(['src', 'README.md'])
    expect(tree[0]?.children[0]?.children.map(node => node.name)).toEqual([
      'claude.py',
      'cli.py'
    ])
  })

  it('keeps parent folders when a search matches a nested file', () => {
    const tree = buildFileTree([
      entry('src/tools/claude.py'),
      entry('README.md')
    ])
    const filtered = filterFileTree(tree, 'claude')
    expect(filtered).toHaveLength(1)
    expect(filtered[0]?.children[0]?.children[0]?.name).toBe('claude.py')
  })

  it('builds breadcrumbs from the repository and the open file', () => {
    expect(breadcrumbParts('fastfold-agent-cli', 'src/tools/claude.py')).toEqual([
      'fastfold-agent-cli',
      'src',
      'tools',
      'claude.py'
    ])
  })

  it('drops a workspace folder named with the session id', () => {
    expect(
      breadcrumbParts(
        '9819556b-404c-436f-baef-6181ae46720a',
        'sites/protein-design-papers/src/index.html'
      )
    ).toEqual(['sites', 'protein-design-papers', 'src', 'index.html'])
  })
})
