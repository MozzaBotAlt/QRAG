import { NextResponse } from 'next/server'

const artworks = [
  { id: 'QAW-001', title: 'Blue Hour, Reassembled', artist: 'Mina Okafor', year: '2024', medium: 'Pigment, acrylic, found light', description: 'A study in the quiet tension between geometry and gesture. Okafor layers color like a signal searching for its source.', image: '/art-aurora.png', accent: 'cyan' },
  { id: 'QAW-002', title: 'Soft Systems', artist: 'Jules Renard', year: '2023', medium: 'Ink, oil stick on canvas', description: 'A visual conversation between precise marks and instinctive movement, made for the spaces in between.', image: '/art-echo.png', accent: 'coral' },
  { id: 'QAW-003', title: 'Tidal Memory', artist: 'Aya Watanabe', year: '2025', medium: 'Screenprint, digital collage', description: 'Watanabe maps the rhythm of a changing coastline through saturated color and repeating organic forms.', image: '/art-tide.png', accent: 'lime' },
]

export async function GET(request: Request) {
  const searchParams = new URL(request.url).searchParams
  const id = searchParams.get('id')?.trim() || searchParams.get('barcode_id')?.trim()
  const backendUrl = process.env.ART_BACKEND_URL?.trim()

  if (backendUrl) {
    try {
      const url = new URL(backendUrl)
      if (id) url.searchParams.set('id', id)
      const upstream = await fetch(url, { cache: 'no-store' })
      return new NextResponse(await upstream.text(), { status: upstream.status, headers: { 'content-type': upstream.headers.get('content-type') ?? 'application/json' } })
    } catch (error) {
      console.error('Artwork backend GET failed', error)
      return NextResponse.json({ error: 'Artwork backend unavailable' }, { status: 502 })
    }
  }

  if (!id) {
    return NextResponse.json(artworks.map((artwork) => ({
      qr_id: artwork.id,
      barcode_id: artwork.id,
      title: artwork.title,
      description: artwork.description,
      image_url: artwork.image,
    })))
  }

  const artwork = artworks.find((item) => item.id.toUpperCase() === id.toUpperCase())
  return artwork ? NextResponse.json({
    ...artwork,
    qr_id: artwork.id,
    barcode_id: artwork.id,
    image_url: artwork.image,
  }) : NextResponse.json({ error: 'Artwork not found' }, { status: 404 })
}

async function proxyWrite(request: Request, method: 'POST' | 'PUT') {
  const backendUrl = process.env.ART_BACKEND_URL?.trim()
  if (!backendUrl) {
    return NextResponse.json({ error: 'Artwork backend is not configured' }, { status: 503 })
  }

  try {
    const url = new URL(backendUrl)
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
