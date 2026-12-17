const status = document.querySelector('#artwork-status')
const detail = document.querySelector('#artwork-detail')
const backLink = document.querySelector('#back-to-gallery')

async function loadArtwork() {
  const artworkId = new URLSearchParams(window.location.search).get('id')?.trim()
  if (!artworkId) {
    status.textContent = 'This artwork link is missing its QR ID.'
    status.classList.add('error')
    backLink.hidden = false
    return
  }

  try {
    const response = await fetch(`/api/artworks?id=${encodeURIComponent(artworkId)}`, {
      headers: { Accept: 'application/json' },
    })
    const artwork = await response.json()
    if (!response.ok) throw new Error(artwork.error || 'Artwork not found.')
    const imageUrl = artwork.image_url || artwork.image
    if (!imageUrl || !(artwork.barcode_id || artwork.qr_id)) throw new Error('The artwork record is incomplete.')

    document.title = `${artwork.title || 'Artwork'} — QRAG`
    document.querySelector('#detail-id').textContent = `BARCODE ID / ${artwork.barcode_id || artwork.qr_id}`
    document.querySelector('#detail-title').textContent = artwork.title || 'Untitled artwork'
    const artistDetails = [
      artwork.artist,
      artwork.student_class ? `Class: ${artwork.student_class}` : '',
      artwork.student_batch ? `Batch: ${artwork.student_batch}` : '',
    ].filter(Boolean).join(' · ')
    const artist = document.querySelector('#detail-artist')
    artist.textContent = artistDetails
    artist.hidden = !artistDetails
    document.querySelector('#detail-description').textContent = artwork.description || 'No description provided.'
    const image = document.querySelector('#detail-image')
    image.src = imageUrl
    image.alt = artwork.title || 'Student artwork'
    image.addEventListener('error', () => {
      detail.hidden = true
      status.hidden = false
      status.textContent = 'The artwork image could not be loaded.'
      status.classList.add('error')
      backLink.hidden = false
    }, { once: true })
    detail.hidden = false
    status.hidden = true
    try {
      const tourResponse = await fetch('/api/artworks', { cache: 'no-store' })
      if (!tourResponse.ok) throw new Error('Tour stops could not be loaded.')
      const tour = await tourResponse.json()
      if (!Array.isArray(tour)) throw new Error('The gallery returned an invalid tour.')
      const ids = [artwork.barcode_id, artwork.qr_id].filter(Boolean)
      const index = tour.findIndex((stop) => ids.includes(stop.barcode_id) || ids.includes(stop.qr_id))
      if (index >= 0) {
        document.querySelector('#tour-position').textContent = `STOP ${index + 1} OF ${tour.length}`
        const nextId = tour[index + 1]?.barcode_id || tour[index + 1]?.qr_id
        if (nextId) {
          const next = document.querySelector('#next-stop')
          next.href = `/artwork.html?id=${encodeURIComponent(nextId)}`
          next.hidden = false
        }
      }
    } catch (error) {
      console.error('Could not load the next tour stop.', error)
      document.querySelector('#tour-position').textContent = 'Tour navigation is unavailable. Scan another artwork to continue.'
    }
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : 'Artwork could not be loaded.'
    status.classList.add('error')
    backLink.hidden = false
  }
}

loadArtwork()
