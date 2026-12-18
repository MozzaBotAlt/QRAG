import { NextResponse } from 'next/server'
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  AdminRateLimitError,
  adminBackendRequest,
  adminToken,
  exchangePassword,
  isAdminRequest,
} from '@/lib/admin-auth'

function sessionCookie(value: string, maxAge: number) {
  return [
    `${ADMIN_SESSION_COOKIE}=${value}`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAge}`,
    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
  ].join('; ')
}

export async function GET(request: Request) {
  try {
    return NextResponse.json({ authenticated: await isAdminRequest(request) }, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (error) {
    console.error('Admin session validation failed', error)
    return NextResponse.json({ error: 'Admin access is temporarily unavailable.' }, { status: 503 })
  }
}

export async function POST(request: Request) {
  let body: { password?: unknown } | null
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Enter the password.' }, { status: 400 })
  }

  if (typeof body?.password !== 'string' || !body.password || Buffer.byteLength(body.password) > 72) {
    return NextResponse.json({ error: 'Enter a valid password.' }, { status: 400 })
  }

  try {
    const token = await exchangePassword(body.password)
    if (!token) return NextResponse.json({ error: 'Invalid QRAG password.' }, { status: 401 })
    return NextResponse.json({ authenticated: true }, {
      headers: {
        'Cache-Control': 'no-store',
        'Set-Cookie': sessionCookie(token, ADMIN_SESSION_TTL_SECONDS),
      },
    })
  } catch (error) {
    if (error instanceof AdminRateLimitError) {
      return NextResponse.json({ error: error.message }, { status: 429 })
    }
    console.error('Admin sign-in failed', error)
    return NextResponse.json({ error: 'Admin access is temporarily unavailable.' }, { status: 503 })
  }
}

export async function DELETE(request: Request) {
  const token = adminToken(request)
  if (token) {
    try {
      const response = await adminBackendRequest('session', token, { method: 'DELETE' })
      if (!response.ok && response.status !== 401) throw new Error(`Sign-out service returned ${response.status}.`)
    } catch (error) {
      console.error('Admin sign-out failed', error)
      return NextResponse.json({ error: 'Sign-out is temporarily unavailable.' }, { status: 503 })
    }
  }
  return NextResponse.json({ authenticated: false }, {
    headers: {
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookie('', 0),
    },
  })
}
