export const ADMIN_SESSION_COOKIE = 'qrag_admin_session'
export const ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 8

const CLIENT_KEY = 'qrag'
const CLIENT_FOLDER = '/clients/qrag/'

function apiUrl(path: string) {
  const base = (process.env.SIGNAGE_API_BASE || 'https://gapim.onrender.com/infositemrsm/').replace(/\/+$/, '')
  return new URL(`${base}/api/${path}`)
}

export async function exchangeAccessCode(code: string) {
  const response = await fetch(apiUrl('manager/auth-code'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ code }),
    cache: 'no-store',
  })
  if (response.status === 401) return null
  if (!response.ok) throw new Error(`Access-code service returned ${response.status}.`)
  const result = await response.json()
  if (result.clientKey !== CLIENT_KEY || result.folderPath !== CLIENT_FOLDER || typeof result.token !== 'string') return null
  return result.token as string
}

export async function isAdminRequest(request: Request) {
  const cookie = (request.headers.get('cookie') || '').split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_SESSION_COOKIE}=`))
  const token = cookie?.slice(ADMIN_SESSION_COOKIE.length + 1)
  if (!token) return false

  const response = await fetch(apiUrl('session'), {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  })
  if (response.status === 401) return false
  if (!response.ok) throw new Error(`Access-code session service returned ${response.status}.`)
  const session = await response.json()
  return session.clientKey === CLIENT_KEY && session.folderPath === CLIENT_FOLDER && session.role === 'manager'
}
