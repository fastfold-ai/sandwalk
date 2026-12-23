import { expect, test } from '@playwright/test'

const api = process.env.SANDWALK_API_URL || 'http://127.0.0.1:8787'

test('coding routes stay hidden unless the flag is on', async ({ request }) => {
  const health = await request.get(`${api}/v1/health`)
  expect(health.ok()).toBeTruthy()
  const body = await health.json()
  const enabled = Boolean(body?.capabilities?.codingFeatures)
  const features = await request.get(`${api}/v1/coding-agents`)
  expect(features.ok()).toBeTruthy()
  expect((await features.json()).enabled).toBe(enabled)
})
