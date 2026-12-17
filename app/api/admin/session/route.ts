import { NextResponse } from 'next/server'
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  exchangeAccessCode,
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
  let body: { code?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Enter the access code.' }, { status: 400 })
  }

  if (typeof body.code !== 'string' || !body.code.trim() || body.code.trim().length > 128) {
    return NextResponse.json({ error: 'Enter a valid access code.' }, { status: 400 })
  }

  try {
    const token = await exchangeAccessCode(body.code.trim())
    if (!token) return NextResponse.json({ error: 'Invalid QRAG access code.' }, { status: 401 })
    return NextResponse.json({ authenticated: true }, {
      headers: {
        'Cache-Control': 'no-store',
        'Set-Cookie': sessionCookie(token, ADMIN_SESSION_TTL_SECONDS),
      },
    })
  } catch (error) {
    console.error('Admin sign-in failed', error)
    return NextResponse.json({ error: 'Admin access is temporarily unavailable.' }, { status: 503 })
  }
}

export async function DELETE() {
  return NextResponse.json({ authenticated: false }, {
    headers: {
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookie('', 0),
    },
  })
}
