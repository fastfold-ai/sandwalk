import { describe, expect, it } from 'vitest'

import { diffTotals, parseDiffFiles, splitPath } from '@/lib/diff-lines'

const DIFF = `diff --git a/src/app.py b/src/app.py
index 1111111..2222222 100644
--- a/src/app.py
+++ b/src/app.py
@@ -1,4 +1,5 @@
 import os
-print("v1")
+print("v2")
+print("v3")
 
 def main():
diff --git a/new.md b/new.md
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/new.md
@@ -0,0 +1,2 @@
+# Title
+Body
diff --git a/old.txt b/old.txt
deleted file mode 100644
index 4444444..0000000
--- a/old.txt
+++ /dev/null
@@ -1,1 +0,0 @@
-gone
diff --git a/logo.png b/logo.png
index 5555555..6666666 100644
Binary files a/logo.png and b/logo.png differ
`

describe('parseDiffFiles', () => {
  const files = parseDiffFiles(DIFF)

  it('splits a diff into files with their status', () => {
    expect(files.map(file => [file.path, file.status])).toEqual([
      ['src/app.py', 'modified'],
      ['new.md', 'added'],
      ['old.txt', 'deleted'],
      ['logo.png', 'modified']
    ])
  })

  it('numbers lines on both sides', () => {
    const lines = files[0].hunks[0].lines
    expect(lines[0]).toEqual({ kind: 'ctx', text: 'import os', oldLine: 1, newLine: 1 })
    expect(lines[1]).toEqual({ kind: 'del', text: 'print("v1")', oldLine: 2, newLine: null })
    expect(lines[2]).toEqual({ kind: 'add', text: 'print("v2")', oldLine: null, newLine: 2 })
    expect(lines[3]).toEqual({ kind: 'add', text: 'print("v3")', oldLine: null, newLine: 3 })
    expect(lines[5]).toEqual({ kind: 'ctx', text: 'def main():', oldLine: 4, newLine: 5 })
  })

  it('counts added and removed lines per file and in total', () => {
    expect(files.map(file => [file.added, file.removed])).toEqual([
      [2, 1],
      [2, 0],
      [0, 1],
      [0, 0]
    ])
    expect(diffTotals(files)).toEqual({ added: 4, removed: 2 })
  })

  it('marks binary files', () => {
    expect(files[3].binary).toBe(true)
    expect(files[3].hunks).toEqual([])
  })

  it('keeps several hunks of one file apart', () => {
    const two = parseDiffFiles(
      'diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-a\n+b\n@@ -10,2 +10,2 @@ def f():\n c\n-d\n+e\n'
    )
    expect(two[0].hunks).toHaveLength(2)
    expect(two[0].hunks[1].lines[0]).toMatchObject({ oldLine: 10, newLine: 10 })
  })

  it('reads renames', () => {
    const renamed = parseDiffFiles(
      'diff --git a/a.txt b/b.txt\nsimilarity index 100%\nrename from a.txt\nrename to b.txt\n'
    )
    expect(renamed[0]).toMatchObject({ path: 'b.txt', oldPath: 'a.txt', status: 'renamed' })
  })

  it('returns nothing for an empty diff', () => {
    expect(parseDiffFiles('')).toEqual([])
  })
})

describe('splitPath', () => {
  it('separates the folder from the file name', () => {
    expect(splitPath('src/agent/routes.py')).toEqual({ dir: 'src/agent/', name: 'routes.py' })
    expect(splitPath('README.md')).toEqual({ dir: '', name: 'README.md' })
  })
})
