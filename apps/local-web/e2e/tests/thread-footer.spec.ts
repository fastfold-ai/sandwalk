/**
 * A coding chat shows its branch and its machine in a row under the
 * composer, and that row's "Continue on" menu moves the chat to a sandbox.
 *
 * Needs coding features on (`SANDWALK_CODING_FEATURES=1` for the API);
 * skipped otherwise. Remote machines are a desktop-only choice, so they are
 * covered by the component tests, not here.
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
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

function makeRepository(): string {
  const folder = mkdtempSync(join(tmpdir(), 'sandwalk-footer-'))
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=E2E', '-c', 'user.email=e2e@example.com', ...args],
      { cwd: folder, stdio: 'ignore' }
    )
  git('init', '--initial-branch=footer-branch')
  writeFileSync(join(folder, 'README.md'), 'hello\n')
  git('add', '-A')
  git('commit', '-m', 'first')
  // One uncommitted change, so the branch shows a count.
  writeFileSync(join(folder, 'notes.txt'), 'draft\n')
  return folder
}

test('branch and machine sit under the composer, and the chat can move to a sandbox', async ({
  page
}) => {
  const health = await api<{ capabilities?: { codingFeatures?: boolean } }>(
    '/health'
  )
  test.skip(!health.capabilities?.codingFeatures, 'coding features are off')

  const folder = makeRepository()
  const session = await api<{ id: string }>('/sessions', {
    method: 'POST',
    body: JSON.stringify({
      title: '[e2e] thread footer',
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

    const footer = page.locator('[data-thread-footer]')
    await expect(footer).toBeVisible({ timeout: 30_000 })
    const branch = footer.getByRole('button', { name: 'Thread details' })
    await expect(branch).toContainText('footer-branch')
    await expect(branch).toContainText('+1')

    // The row is below the composer, not floating over the transcript.
    const composer = page.getByPlaceholder('Ask Agent')
    const composerBox = await composer.boundingBox()
    const footerBox = await footer.boundingBox()
    expect(composerBox && footerBox).toBeTruthy()
    expect(footerBox!.y).toBeGreaterThan(composerBox!.y + composerBox!.height)
    await expect(
      page.getByRole('button', { name: 'Thread details' })
    ).toHaveCount(1)

    // The branch menu opens upward and stays inside the window.
    await branch.click()
    const branchMenu = page.locator('[data-thread-details-menu]')
    await expect(branchMenu.getByText('Current checkout')).toBeVisible()
    const menuBox = await branchMenu.boundingBox()
    expect(menuBox!.y).toBeGreaterThanOrEqual(0)
    expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(footerBox!.y + 1)
    await page.keyboard.press('Escape')
    await expect(branchMenu).toHaveCount(0)

    const continueOn = footer.getByRole('button', { name: 'Continue on' })
    await expect(continueOn).toContainText(/This (Mac|PC)/)
    await continueOn.click()
    await expect(page.getByRole('button', { name: /Remote machine/ })).toHaveCount(0)
    // Only the hovered row is highlighted; the current one just has a check.
    const menu = page.locator('[data-run-on-menu]')
    const thisMachine = menu.getByRole('button', { name: /^This (Mac|PC)$/ })
    const sandbox = menu.getByRole('button', { name: 'Sandbox', exact: true })
    await sandbox.hover()
    const background = (locator: typeof sandbox) =>
      locator.evaluate(node => getComputedStyle(node).backgroundColor)
    expect(await background(thisMachine)).not.toBe(await background(sandbox))
    // Hover alone opens the submenu, inside the window.
    const submenu = menu.getByRole('menu', { name: 'Sandbox' })
    await expect(submenu).toBeVisible()
    const submenuBox = await submenu.boundingBox()
    const viewport = page.viewportSize()!
    expect(submenuBox!.x).toBeGreaterThanOrEqual(0)
    expect(submenuBox!.x + submenuBox!.width).toBeLessThanOrEqual(viewport.width)
    expect(submenuBox!.y + submenuBox!.height).toBeLessThanOrEqual(viewport.height)
    const modal = submenu.getByRole('button', { name: /^Modal/ })
    await expect(modal).toBeVisible()

    const settings = await api<{ modalConfigured?: boolean }>(
      '/settings/sandbox'
    )
    if (!settings.modalConfigured) {
      await expect(modal).toContainText('Not connected')
      return
    }

    // Record the switch without starting a real sandbox.
    const updates: Array<Record<string, unknown>> = []
    await page.route(`**/v1/sessions/${session.id}`, async route => {
      const request = route.request()
      if (request.method() !== 'PATCH') return route.continue()
      updates.push(request.postDataJSON() as Record<string, unknown>)
      await route.abort()
    })
    await modal.click()
    await expect
      .poll(() => updates.length, { timeout: 10_000 })
      .toBeGreaterThan(0)
    expect(updates[0]).toMatchObject({ sandbox_backend: 'modal' })
  } finally {
    await api(`/sessions/${session.id}`, { method: 'DELETE' }).catch(() => {})
    rmSync(folder, { recursive: true, force: true })
  }
})
