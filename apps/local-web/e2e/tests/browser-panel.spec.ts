/**
 * The coding browser lists a chat's local server, can stop it, and can keep
 * more than one tab. Needs coding features on.
 */
import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect, test } from '@playwright/test'

import { resolveE2EEnv } from '../fixtures/env'

const env = resolveE2EEnv()

function headers(): Record<string, string> {
  const out: Record<string, string> = { 'content-type': 'application/json' }
  if (env.apiKey) out.Authorization = `Bearer ${env.apiKey}`
  return out
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${env.apiUrl}/v1${path}`, {
    ...init,
    headers: headers()
  })
  if (!response.ok) throw new Error(`API ${response.status} ${path}`)
  const text = await response.text()
  return (text ? JSON.parse(text) : undefined) as T
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close(error => (error ? reject(error) : resolve(port)))
    })
  })
}

test('browser lists a chat server, opens a second tab, and can stop the server', async ({
  page
}) => {
  const health = await api<{ capabilities?: { codingFeatures?: boolean } }>(
    '/health'
  )
  test.skip(!health.capabilities?.codingFeatures, 'coding features are off')

  const folder = mkdtempSync(join(tmpdir(), 'sandwalk-browser-'))
  writeFileSync(
    join(folder, 'index.html'),
    '<html><head><title>E2E Preview</title></head><body><h1>Hello browser</h1></body></html>'
  )
  const port = await freePort()
  const server: ChildProcess = spawn(
    'python3',
    ['-m', 'http.server', String(port), '--bind', '127.0.0.1'],
    { cwd: folder, stdio: 'ignore' }
  )
  const session = await api<{ id: string }>('/sessions', {
    method: 'POST',
    body: JSON.stringify({
      title: '[e2e] browser panel',
      workspacePath: folder,
      clientSurface: 'ui'
    })
  })

  try {
    const storage: Record<string, string> = {
      'fastfold.backend.url': env.apiUrl,
      'fastfold.open-session-tabs-by-project': JSON.stringify({
        __all__: [session.id]
      }),
      'fastfold.project-scope-id': '',
      'fastfold.sidebar-collapsed': 'false'
    }
    if (env.apiKey) {
      storage['sandwalk.remembered-auth'] = JSON.stringify({
        [env.apiUrl]: { apiKey: env.apiKey, expiresAt: Date.now() + 3_600_000 }
      })
    }
    await page.addInitScript(entries => {
      for (const [k, v] of Object.entries(entries))
        window.localStorage.setItem(k, v)
    }, storage)
    await page.goto(`/agents/${session.id}`)

    const addTab = page.getByRole('button', { name: 'Open a panel tab' })
    if (await addTab.isVisible().catch(() => false)) {
      await addTab.click()
      await page.getByRole('menuitem', { name: 'Browser' }).click()
    } else {
      const expand = page.getByRole('button', { name: 'Expand apps' })
      if (await expand.isVisible().catch(() => false)) await expand.click()
      await page.getByRole('button', { name: 'Browser', exact: true }).click()
    }
    const panel = page.locator(`[data-browser-panel="${session.id}"]`)
    await expect(panel).toBeVisible({ timeout: 20_000 })

    const chip = panel.getByRole('button', { name: new RegExp(`localhost:${port}`) })
    await expect(chip).toBeVisible({ timeout: 20_000 })
    await chip.click()
    await expect(panel.getByTitle('Web page')).toHaveAttribute(
      'src',
      new RegExp(`localhost:${port}|127\\.0\\.0\\.1:${port}`)
    )

    await panel.getByLabel('New browser tab').click()
    await expect(panel.getByLabel('New browser tab')).toBeVisible()
    await expect(panel.getByText('New tab')).toBeVisible()

    await panel.getByLabel(`Stop server on port ${port}`).click()
    await expect(panel.getByLabel(`Stop server on port ${port}`)).toHaveCount(0, {
      timeout: 15_000
    })
  } finally {
    server.kill()
    rmSync(folder, { recursive: true, force: true })
    await fetch(`${env.apiUrl}/v1/sessions/${session.id}`, {
      method: 'DELETE',
      headers: headers()
    }).catch(() => undefined)
  }
})
