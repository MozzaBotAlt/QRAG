import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { getSiteUrl } from './site-url.ts'

const originalSiteUrl = process.env.SITE_URL
const originalVercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL
afterEach(() => {
  if (originalSiteUrl === undefined) delete process.env.SITE_URL
  else process.env.SITE_URL = originalSiteUrl
  if (originalVercelUrl === undefined) delete process.env.VERCEL_PROJECT_PRODUCTION_URL
  else process.env.VERCEL_PROJECT_PRODUCTION_URL = originalVercelUrl
})

test('uses the canonical site origin before the Vercel production domain', () => {
  process.env.SITE_URL = 'https://gallery.example'
  process.env.VERCEL_PROJECT_PRODUCTION_URL = 'preview.example'
  assert.equal(getSiteUrl().href, 'https://gallery.example/')
  delete process.env.SITE_URL
  assert.equal(getSiteUrl().href, 'https://preview.example/')
})

test('does not guess a URL and rejects invalid configured origins', () => {
  delete process.env.SITE_URL
  delete process.env.VERCEL_PROJECT_PRODUCTION_URL
  assert.equal(getSiteUrl(), undefined)
  for (const url of ['https://gallery.example/path', 'https://user:pass@gallery.example', 'javascript:alert(1)']) {
    process.env.SITE_URL = url
    assert.throws(() => getSiteUrl())
  }
})
