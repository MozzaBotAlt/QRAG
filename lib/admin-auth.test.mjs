import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { exchangeAccessCode, isAdminRequest } from './admin-auth.ts'

const originalFetch = globalThis.fetch
afterEach(() => { globalThis.fetch = originalFetch })

test('access codes are accepted only for the QRAG client', async () => {
  globalThis.fetch = async () => Response.json({
    clientKey: 'qrag', folderPath: '/clients/qrag/', token: 'signed-token',
  })
  assert.equal(await exchangeAccessCode('code'), 'signed-token')
  globalThis.fetch = async () => Response.json({
    clientKey: 'other', folderPath: '/clients/other/', token: 'signed-token',
  })
  assert.equal(await exchangeAccessCode('code'), null)
})

test('protected requests require an active QRAG manager session', async () => {
  const request = new Request('http://localhost/api/admin/artworks', {
    headers: { cookie: 'qrag_admin_session=signed-token' },
  })
  globalThis.fetch = async (_url, options) => {
    assert.equal(options.headers.Authorization, 'Bearer signed-token')
    return Response.json({ clientKey: 'qrag', folderPath: '/clients/qrag/', role: 'manager' })
  }
  assert.equal(await isAdminRequest(request), true)
  globalThis.fetch = async () => Response.json({ clientKey: 'qrag', folderPath: '/clients/qrag/', role: 'display' })
  assert.equal(await isAdminRequest(request), false)
  globalThis.fetch = async () => new Response(null, { status: 401 })
  assert.equal(await isAdminRequest(request), false)
  globalThis.fetch = async () => new Response(null, { status: 503 })
  await assert.rejects(isAdminRequest(request))
})
