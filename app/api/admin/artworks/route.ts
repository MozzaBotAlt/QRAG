import { NextResponse } from 'next/server'
import { isAdminRequest } from '@/lib/admin-auth'
import { getArtworksBackendUrl } from '@/lib/artworks-backend'

function unauthorized() {
  return NextResponse.json({ error: 'Admin sign-in is required.' }, { status: 401 })
}

export async function GET(request: Request) {
  try {
    if (!await isAdminRequest(request)) return unauthorized()
    const upstream = await fetch(getArtworksBackendUrl(), { cache: 'no-store' })
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        'Cache-Control': 'no-store',
        'content-type': upstream.headers.get('content-type') ?? 'application/json',
      },
    })
  } catch (error) {
    console.error('Admin artwork list failed', error)
    return NextResponse.json({ error: 'Artwork backend unavailable.' }, { status: 502 })
  }
}

export async function PUT(request: Request) {
  const requestUrl = new URL(request.url)
  const id = requestUrl.searchParams.get('id')?.trim() || requestUrl.searchParams.get('barcode_id')?.trim()
  if (!id) return NextResponse.json({ error: 'An artwork ID is required.' }, { status: 400 })

  try {
    if (!await isAdminRequest(request)) return unauthorized()
    const url = getArtworksBackendUrl()
    url.searchParams.set('id', id)
    const contentType = request.headers.get('content-type') ?? ''
    const body = contentType.includes('multipart/form-data')
      ? await request.formData()
      : await request.text()
    const upstream = await fetch(url, {
      method: 'PUT',
      body,
      headers: {
        ...(contentType && !contentType.includes('multipart/form-data')
          ? { 'content-type': contentType }
          : {}),
        ...(process.env.ART_BACKEND_ADMIN_TOKEN
          ? { 'x-admin-token': process.env.ART_BACKEND_ADMIN_TOKEN }
          : {}),
      },
    })
    return new NextResponse(await upstream.text(), {
      status: upstream.status,
      headers: {
        'Cache-Control': 'no-store',
        'content-type': upstream.headers.get('content-type') ?? 'application/json',
      },
    })
  } catch (error) {
    console.error('Admin artwork update failed', error)
    return NextResponse.json({ error: 'Artwork backend unavailable.' }, { status: 502 })
  }
}
