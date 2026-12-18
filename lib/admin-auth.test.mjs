import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { AdminRateLimitError, adminBackendRequest, exchangePassword, isAdminRequest } from './admin-auth.ts'

const originalFetch = globalThis.fetch
const originalBackend = process.env.ART_BACKEND_URL
afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalBackend === undefined) delete process.env.ART_BACKEND_URL
  else process.env.ART_BACKEND_URL = originalBackend
})

test('password exchange goes to the configured backend and rejects malformed sessions', async () => {
  process.env.ART_BACKEND_URL = 'https://gapim.onrender.com/api/artworks'
  const token = 'a'.repeat(64)
  globalThis.fetch = async (url, options) => {
    assert.equal(url.href, 'https://gapim.onrender.com/api/qrag/admin/session')
    assert.deepEqual(JSON.parse(options.body), { password: 'a password with spaces ' })
    return Response.json({ token })
  }
  assert.equal(await exchangePassword('a password with spaces '), token)
  globalThis.fetch = async () => new Response(null, { status: 401 })
  assert.equal(await exchangePassword('wrong'), null)
  globalThis.fetch = async () => Response.json({ token: 'invalid' })
  await assert.rejects(exchangePassword('password'))
  globalThis.fetch = async () => new Response(null, { status: 429 })
  await assert.rejects(exchangePassword('password'), AdminRateLimitError)
})

test('protected requests require an active backend session and forward bearer tokens', async () => {
  const token = 'b'.repeat(64)
  const request = new Request('http://localhost/api/admin/artworks', {
    headers: { cookie: `qrag_admin_session=${token}` },
  })
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.Authorization, `Bearer ${token}`)
    return Response.json({ authenticated: true })
  }
  assert.equal(await isAdminRequest(request), true)
  await adminBackendRequest('password', token, { method: 'PUT', headers: { 'content-type': 'application/json' } })
  globalThis.fetch = async () => new Response(null, { status: 401 })
  assert.equal(await isAdminRequest(request), false)
  globalThis.fetch = async () => new Response(null, { status: 503 })
  await assert.rejects(isAdminRequest(request))
  assert.equal(await isAdminRequest(new Request('http://localhost', {
    headers: { cookie: 'qrag_admin_session=old-jwt' },
  })), false)
})
