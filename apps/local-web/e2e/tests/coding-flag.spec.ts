import { expect, test } from '@playwright/test'

import { resolveE2EEnv } from '../fixtures/env'

const env = resolveE2EEnv()

test('coding routes stay hidden unless the flag is on', async ({ request }) => {
  const headers = env.apiKey ? { Authorization: `Bearer ${env.apiKey}` } : undefined
  const health = await request.get(`${env.apiUrl}/v1/health`)
  expect(health.ok()).toBeTruthy()
  const body = await health.json()
  const enabled = Boolean(body?.capabilities?.codingFeatures)
  const features = await request.get(`${env.apiUrl}/v1/coding-agents`, { headers })
  expect(features.ok()).toBeTruthy()
  expect((await features.json()).enabled).toBe(enabled)
})
