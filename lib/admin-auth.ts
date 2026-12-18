import { getArtworksBackendUrl } from './artworks-backend.ts'

export const ADMIN_SESSION_COOKIE = 'qrag_admin_session'
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 8

export class AdminRateLimitError extends Error {}

function apiUrl(path: string) {
  return new URL(`/api/qrag/admin/${path}`, getArtworksBackendUrl())
}

export function adminToken(request: Request) {
  const cookie = (request.headers.get('cookie') || '').split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`))
  const token = cookie?.slice(ADMIN_SESSION_COOKIE.length + 1)
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null
}

export async function exchangePassword(password: string) {
  const response = await fetch(apiUrl('session'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password }),
    cache: 'no-store',
  })
  if (response.status === 401) return null
  if (response.status === 429) throw new AdminRateLimitError('Too many sign-in attempts. Try again later.')
  if (!response.ok) throw new Error(`Password service returned ${response.status}.`)
  const result = await response.json()
  if (typeof result.token !== 'string' || !/^[a-f0-9]{64}$/.test(result.token)) {
    throw new Error('Password service returned an invalid session.')
  }
  return result.token as string
}

export async function adminBackendRequest(path: string, token: string, options: RequestInit = {}) {
  return fetch(apiUrl(path), {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
}

export async function isAdminRequest(request: Request) {
  const token = adminToken(request)
  if (!token) return false
  const response = await adminBackendRequest('session', token)
  if (response.status === 401) return false
  if (!response.ok) throw new Error(`Admin session service returned ${response.status}.`)
  const session = await response.json()
  return session.authenticated === true
}
