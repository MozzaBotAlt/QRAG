import { NextResponse } from 'next/server'
import { adminBackendRequest, adminToken, ADMIN_SESSION_COOKIE } from '@/lib/admin-auth'

export async function PUT(request: Request) {
  const token = adminToken(request)
  if (!token) return NextResponse.json({ error: 'Admin sign-in is required.' }, { status: 401 })

  let body: { currentPassword?: unknown, newPassword?: unknown } | null
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Enter the current and new passwords.' }, { status: 400 })
  }
  if (typeof body?.currentPassword !== 'string' || typeof body.newPassword !== 'string') {
    return NextResponse.json({ error: 'Enter the current and new passwords.' }, { status: 400 })
  }

  try {
    const response = await adminBackendRequest('password', token, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ currentPassword: body.currentPassword, newPassword: body.newPassword }),
    })
    const result = await response.text()
    const headers: Record<string, string> = {
      'Cache-Control': 'no-store',
      'content-type': response.headers.get('content-type') ?? 'application/json',
    }
    if (response.ok) {
      headers['Set-Cookie'] = `${ADMIN_SESSION_COOKIE}=; Path=/api; HttpOnly; SameSite=Strict; Max-Age=0${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
    }
    return new NextResponse(result, { status: response.status, headers })
  } catch (error) {
    console.error('Admin password change failed', error)
    return NextResponse.json({ error: 'Password change is temporarily unavailable.' }, { status: 503 })
  }
}
