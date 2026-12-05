import { createHmac, timingSafeEqual } from 'node:crypto'

export const ADMIN_SESSION_COOKIE = 'qrag_admin_session'
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 8

function getAdminPassword() {
  return process.env.ADMIN_PASSWORD
}

export function isAdminPasswordConfigured() {
  return Boolean(getAdminPassword())
}

export function verifyAdminPassword(password: string) {
  const expected = getAdminPassword()
  if (!expected) return false

  const providedBuffer = Buffer.from(password)
  const expectedBuffer = Buffer.from(expected)
  return providedBuffer.length === expectedBuffer.length
    && timingSafeEqual(providedBuffer, expectedBuffer)
}

function signExpiry(expiry: string, password: string) {
  return createHmac('sha256', password).update(expiry).digest('hex')
}

export function createAdminSessionToken() {
  const password = getAdminPassword()
  if (!password) return null

  const expiry = String(Date.now() + ADMIN_SESSION_TTL_SECONDS * 1000)
  return `${expiry}.${signExpiry(expiry, password)}`
}

export function isAdminRequest(request: Request) {
  const password = getAdminPassword()
  if (!password) return false

  const cookieHeader = request.headers.get('cookie') || ''
  const cookie = cookieHeader
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`))
  const token = cookie?.slice(ADMIN_SESSION_COOKIE.length + 1)
  const match = token?.match(/^(\d+)\.([a-f0-9]{64})$/)
  if (!match) return false

  const [, expiry, signature] = match
  const expiresAt = Number(expiry)
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= Date.now()) return false

  const expected = Buffer.from(signExpiry(expiry, password), 'hex')
  const received = Buffer.from(signature, 'hex')
  return expected.length === received.length && timingSafeEqual(expected, received)
}
