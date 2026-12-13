import { writeFileSync } from 'node:fs'
import { join } from 'node:path'

import { expect, type Page, test } from '@playwright/test'

import { E2EApi } from '../fixtures/api'
import { resolveE2EEnv } from '../fixtures/env'
import {
  archiveReport,
  type Measurement,
  recordMeasurement,
  startCollectors,
  stopCollectors
} from '../fixtures/perf'

const env = resolveE2EEnv()
const SUITE = 'longchat'
const TURNS = Number(process.env.SANDWALK_E2E_LONG_CHAT_TURNS || 150)
const CONFIG = { turns: TURNS, viewport: '1600x1000' }
const RUN_ID = process.env.SANDWALK_BENCH_RUN_ID ?? `${Date.now()}`
const START = 'bench-first-prompt'
const END = 'bench-last-answer'
const OTHER_END = 'bench-other-answer'
const SWITCHES = 10

/** What a research chat looks like: prose, a list, a code block, a table. */
function answer(turn: number, marker: string): string {
  return [
    `## Result ${turn}`,
    `The run finished and the **summary** for step ${turn} is below. ${marker}`,
    `- first finding for turn ${turn}\n- second finding with \`inline_code\`\n- third finding`,
    '```python\nimport numpy as np\n\ndef score(x):\n    return float(np.mean(x) * ' +
      turn +
      ')\n\nprint(score([1, 2, 3]))\n```',
    '| metric | value |\n|---|---|\n| rmsd | 1.2 |\n| plddt | 87.4 |\n| ptm | 0.81 |',
    'Next I would validate the top candidates against the held-out set before reporting.'
  ].join('\n\n')
}

function longHistory(sessionId: string, end = END) {
  const data = []
  for (let turn = 0; turn < TURNS; turn += 1) {
    const at = new Date(Date.UTC(2026, 0, 1, 0, turn)).toISOString()
    data.push({
      id: `bench_${sessionId}_u${turn}`,
      sessionId,
      role: 'user',
      content: turn === 0 ? `${START} design a binder` : `follow-up question number ${turn}`,
      createdAt: at
    })
    data.push({
      id: `bench_${sessionId}_a${turn}`,
      sessionId,
      role: 'assistant',
      content: answer(turn, turn === TURNS - 1 ? end : ''),
      createdAt: at
    })
  }
  return { data, feedback: {} }
}

/**
 * Opening a long chat. No model is involved: the chat is a real (empty)
 * session and its message list is served from a fixture, so the numbers
 * are render cost only.
 *
 *   longChatOpen     click in the sidebar → newest message on screen
 *   longChatSettled  scroll to the top → the first message is mounted
 *   longChatReopen   leave and come back → newest message on screen
 *   longChatSwitch   10 switches between two long chats, each waited to paint
 *
 * `longTask.maxMs` is the worst single freeze, `longTaskMs` the total.
 */
test.describe('long chat benchmarks', () => {
  const api = new E2EApi(env)
  let longId = ''
  let otherId = ''
  let shortId = ''
  const longTitle = `[e2e] long chat ${RUN_ID}`
  const otherTitle = `[e2e] other long chat ${RUN_ID}`
  const shortTitle = `[e2e] short chat ${RUN_ID}`

  const record = (m: Measurement) => {
    const latest = recordMeasurement(SUITE, m, CONFIG, RUN_ID)
    // eslint-disable-next-line no-console
    console.log(
      `  ${m.name.padEnd(18)} ${String(m.durationMs).padStart(6)}ms  longTasks=${m.longTasks} (${m.longTaskMs}ms, max ${m.counters['longTask.maxMs'] ?? 0}ms)  ` +
        ['render.TimelineItem', 'render.MessageEntry', 'render.ChatTranscript']
          .map(key => `${key}=${m.counters[key] ?? 0}`)
          .join(' ') +
        `\n  → ${latest}`
    )
  }

  test.beforeAll(async () => {
    longId = (await api.createSession(longTitle)).id
    otherId = (await api.createSession(otherTitle)).id
    shortId = (await api.createSession(shortTitle)).id
  })

  test.afterAll(async () => {
    archiveReport(SUITE)
    await Promise.allSettled([
      api.deleteSession(longId),
      api.deleteSession(otherId),
      api.deleteSession(shortId)
    ])
  })

  async function boot(page: Page) {
    for (const [id, end] of [
      [longId, END],
      [otherId, OTHER_END]
    ]) {
      await page.route(`**/v1/sessions/${id}/messages**`, route => {
        if (route.request().method() !== 'GET') return route.fallback()
        const url = new URL(route.request().url())
        const all = longHistory(id, end).data
        const before = url.searchParams.get('before')
        const tail = url.searchParams.get('tail')
        let data = all
        if (before) {
          const index = all.findIndex(message => message.id === before)
          const limit = Number(url.searchParams.get('limit') || 40)
          data = index < 0 ? [] : all.slice(Math.max(0, index - limit), index)
        } else if (tail) {
          data = all.slice(-Number(tail))
        }
        return route.fulfill({ json: { data, feedback: {} } })
      })
    }
    const storage: Record<string, string> = {
      'fastfold.backend.url': env.apiUrl,
      'fastfold.open-session-tabs-by-project': JSON.stringify({ __all__: [shortId] }),
      'fastfold.project-scope-id': '',
      'fastfold.sidebar-collapsed': 'false'
    }
    if (env.apiKey) {
      storage['sandwalk.remembered-auth'] = JSON.stringify({
        [env.apiUrl]: { apiKey: env.apiKey, expiresAt: Date.now() + 3_600_000 }
      })
    }
    await page.addInitScript(entries => {
      for (const [key, value] of Object.entries(entries)) {
        if (value === '') window.localStorage.removeItem(key)
        else window.localStorage.setItem(key, value)
      }
    }, storage)
    await page.goto(`/agents/${shortId}?perf=1`)
    await expect(row(page, longTitle)).toBeVisible({ timeout: 30_000 })
    // Let bootstrap fetches and first paints finish before measuring.
    await page.waitForTimeout(1500)
  }

  const row = (page: Page, title: string) =>
    page.locator('aside button', { hasText: title }).first()
  const transcript = (page: Page) => page.locator('[data-transcript]')

  async function timed(
    page: Page,
    name: string,
    action: () => Promise<void>
  ): Promise<Measurement> {
    // SANDWALK_BENCH_PROFILE=1 writes a CPU profile per measurement.
    const cdp = process.env.SANDWALK_BENCH_PROFILE
      ? await page.context().newCDPSession(page)
      : null
    if (cdp) {
      await cdp.send('Profiler.enable')
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 })
      await cdp.send('Profiler.start')
    }
    await startCollectors(page)
    const started = Date.now()
    await action()
    const durationMs = Date.now() - started
    const collected = await stopCollectors(page)
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop')
      writeFileSync(
        join(process.cwd(), 'e2e', '.artifacts', `${name}.cpuprofile`),
        JSON.stringify(profile)
      )
    }
    return { name, durationMs, ...collected, fps: 0 }
  }

  test('open: newest message on screen', async ({ page }) => {
    await boot(page)
    record(
      await timed(page, 'longChatOpen', async () => {
        await row(page, longTitle).click()
        await expect(transcript(page).getByText(END)).toBeVisible({ timeout: 60_000 })
      })
    )
    // History appears in place: no entrance animation replayed per row.
    await expect(page.locator('[data-chat-rows] > .animate-in')).toHaveCount(0)
  })

  test('settled: scrolling up reaches the first message', async ({ page }) => {
    await boot(page)
    record(
      await timed(page, 'longChatSettled', async () => {
        await row(page, longTitle).click()
        await expect(transcript(page).getByText(END)).toBeVisible({ timeout: 60_000 })
        const viewport = transcript(page).locator(
          '[data-radix-scroll-area-viewport]'
        )
        await expect
          .poll(
            async () => {
              await viewport.evaluate(node => {
                node.scrollTop = 0
              })
              return transcript(page).getByText(START).count()
            },
            { timeout: 60_000, intervals: [16] }
          )
          .toBeGreaterThan(0)
      })
    )
  })

  test('reopen: leave and come back', async ({ page }) => {
    await boot(page)
    await row(page, longTitle).click()
    await expect(transcript(page).getByText(END)).toBeVisible({ timeout: 60_000 })
    await page.waitForTimeout(500)
    await row(page, shortTitle).click()
    await expect(transcript(page).getByText(END)).toHaveCount(0)
    await page.waitForTimeout(500)
    record(
      await timed(page, 'longChatReopen', async () => {
        await row(page, longTitle).click()
        await expect(transcript(page).getByText(END)).toBeVisible({ timeout: 60_000 })
      })
    )
  })

  test('switch: back and forth between two long chats', async ({ page }) => {
    await boot(page)
    // Timed inside the page, click to painted frame, so the number is the
    // app's and not Playwright's actionability checks.
    const switchOnce = (title: string, marker: string) =>
      page.evaluate(
        ([rowTitle, text]) =>
          new Promise<number>(resolve => {
            const button = [...document.querySelectorAll('aside button')].find(
              node => node.textContent?.includes(rowTitle)
            ) as HTMLElement | undefined
            const started = performance.now()
            button?.click()
            const check = () => {
              const transcript = document.querySelector('[data-transcript]')
              if (transcript?.textContent?.includes(text)) {
                requestAnimationFrame(() => resolve(performance.now() - started))
                return
              }
              requestAnimationFrame(check)
            }
            requestAnimationFrame(check)
          }),
        [title, marker]
      )
    const times: number[] = []
    const measurement = await timed(page, 'longChatSwitch', async () => {
      for (let index = 0; index < SWITCHES; index += 1) {
        const first = index % 2 === 0
        times.push(
          await switchOnce(first ? longTitle : otherTitle, first ? END : OTHER_END)
        )
      }
    })
    // First two are cold opens; the rest are returns to a loaded chat.
    const warm = times.slice(2).sort((a, b) => a - b)
    measurement.counters['switch.coldMs'] = Math.round(Math.max(times[0], times[1]))
    measurement.counters['switch.warmMedianMs'] = Math.round(warm[warm.length >> 1])
    measurement.counters['switch.warmMaxMs'] = Math.round(warm.at(-1) ?? 0)
    record(measurement)
    // eslint-disable-next-line no-console
    console.log(
      `  switch cold=${measurement.counters['switch.coldMs']}ms warm median=${measurement.counters['switch.warmMedianMs']}ms max=${measurement.counters['switch.warmMaxMs']}ms`
    )
  })
})
