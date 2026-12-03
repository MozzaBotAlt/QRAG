import { NextResponse } from 'next/server'

const DEFAULT_BACKEND_URL = 'https://gapim.onrender.com/api/artworks'

function getBackendUrl() {
  const configuredUrl = process.env.ART_BACKEND_URL?.trim() || DEFAULT_BACKEND_URL
  const url = new URL(configuredUrl)
  if (url.pathname === '/') url.pathname = '/api/artworks'
  return url
}

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams
  const id = searchParams.get('id')?.trim() || searchParams.get('barcode_id')?.trim()

  try {
    const url = getBackendUrl()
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
    const url = getBackendUrl()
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
      headers: contentType && !contentType.includes('multipart/form-data')
        ? { 'content-type': contentType }
        : undefined,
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
  return proxyWrite(request, 'PUT')
}
