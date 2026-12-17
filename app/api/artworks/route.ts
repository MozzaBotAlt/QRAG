import { NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-auth'
import { getArtworksBackendUrl } from '@/lib/artworks-backend'

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams
  const id = searchParams.get('id')?.trim() || searchParams.get('barcode_id')?.trim()

  try {
    const url = getArtworksBackendUrl()
    if (id) url.searchParams.set('id', id)
    const upstream = await fetch(url, { cache: 'no-store' })
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
    })
  } catch (error) {
    console.error('Artwork backend GET failed', error)
    return NextResponse.json({ error: 'Artwork backend unavailable' }, { status: 502 })
  }
}

async function proxyWrite(request: Request, method: 'POST' | 'PUT') {
  try {
    const url = getArtworksBackendUrl()
    if (method === 'PUT') {
      const requestUrl = new URL(request.url)
      const id = requestUrl.searchParams.get('id')?.trim() || requestUrl.searchParams.get('barcode_id')?.trim()
      if (id) url.searchParams.set('id', id)
    }

    const contentType = request.headers.get('content-type') ?? ''
    const body = contentType.includes('multipart/form-data')
      ? await request.formData()
      : await request.text()
    const upstream = await fetch(url, {
      method,
      body,
      headers: {
        ...(contentType && !contentType.includes('multipart/form-data')
          ? { 'content-type': contentType }
          : {}),
        ...(method === 'PUT' && process.env.ART_BACKEND_ADMIN_TOKEN
          ? { 'x-admin-token': process.env.ART_BACKEND_ADMIN_TOKEN }
          : {}),
      },
    })
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' },
    })
  } catch (error) {
    console.error(`Artwork backend ${method} failed`, error)
    return NextResponse.json({ error: 'Artwork backend unavailable' }, { status: 502 })
  }
}

export async function POST(request: Request) {
  return proxyWrite(request, 'POST')
}

export async function PUT(request: Request) {
  try {
    if (!await isAdminRequest(request)) {
      return NextResponse.json({ error: 'Admin sign-in is required.' }, { status: 401 })
    }
  } catch (error) {
    console.error('Admin session validation failed', error)
    return NextResponse.json({ error: 'Admin access is temporarily unavailable.' }, { status: 503 })
  }
  return proxyWrite(request, 'PUT')
}
