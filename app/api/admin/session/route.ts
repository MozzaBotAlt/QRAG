import { NextResponse } from 'next/server'
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_TTL_SECONDS,
  createAdminSessionToken,
  isAdminRequest,
  isAdminPasswordConfigured,
  verifyAdminPassword,
} from '@/lib/admin-auth'

function sessionCookie(value: string, maxAge: number) {
  return [
    `${ADMIN_SESSION_COOKIE}=${value}`,
    'Path=/api/admin',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${maxAge}`,
    ...(process.env.NODE_ENV === 'production' ? ['Secure'] : []),
  ].join('; ')
}

export async function GET(request: Request) {
  if (!isAdminPasswordConfigured()) {
    return NextResponse.json({ error: 'Admin access is not configured on the server.' }, { status: 503 })
  }
  return NextResponse.json({ authenticated: isAdminRequest(request) }, {
    headers: { 'Cache-Control': 'no-store' },
  })
}

export async function POST(request: Request) {
  if (!isAdminPasswordConfigured()) {
    return NextResponse.json({ error: 'Admin access is not configured on the server.' }, { status: 503 })
  }

  let body: { password?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Enter the admin password.' }, { status: 400 })
  }

  if (typeof body.password !== 'string' || !verifyAdminPassword(body.password)) {
    return NextResponse.json({ error: 'Incorrect password.' }, { status: 401 })
  }

  const token = createAdminSessionToken()
  if (!token) {
    return NextResponse.json({ error: 'Admin access is not configured on the server.' }, { status: 503 })
  }
  return NextResponse.json({ authenticated: true }, {
    headers: {
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookie(token, ADMIN_SESSION_TTL_SECONDS),
    },
  })
}

export async function DELETE() {
  return NextResponse.json({ authenticated: false }, {
    headers: {
      'Cache-Control': 'no-store',
      'Set-Cookie': sessionCookie('', 0),
    },
  })
}
