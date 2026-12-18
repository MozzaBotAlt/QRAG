const loginPanel = document.querySelector('#login-panel')
const loginForm = document.querySelector('#login-form')
const loginStatus = document.querySelector('#login-status')
const dashboard = document.querySelector('#admin-dashboard')
const logoutButton = document.querySelector('#logout-button')
const archiveStatus = document.querySelector('#archive-status')
const artworkCount = document.querySelector('#artwork-count')
const artworkSearch = document.querySelector('#artwork-search')
const artworkList = document.querySelector('#artwork-list')
const editor = document.querySelector('#artwork-editor')
const editorTitle = document.querySelector('#edit-title')
const editorDescription = document.querySelector('#edit-description')
const editorArtist = document.querySelector('#edit-artist')
const editorStudentClass = document.querySelector('#edit-student-class')
const editorStudentBatch = document.querySelector('#edit-student-batch')
const editorTourOrder = document.querySelector('#edit-tour-order')
const editorImage = document.querySelector('#edit-image')
const editorStatus = document.querySelector('#editor-status')
const editorHeading = document.querySelector('#editor-title')
const editorEmpty = document.querySelector('#editor-empty')
const currentImageWrap = document.querySelector('#current-image-wrap')
const currentImage = document.querySelector('#current-image')
const recordData = document.querySelector('#record-data')
const recordFields = document.querySelector('#record-fields')
let artworks = []
let selectedId = ''

function showStatus(element, message, isError = false) {
  element.textContent = message
  element.classList.toggle('error', isError)
}

async function readResponse(response) {
  const text = await response.text()
  try {
    return text ? JSON.parse(text) : {}
  } catch {
    return { error: text || `Request failed (${response.status}).` }
  }
}

function artworkId(artwork) {
  return String(artwork.barcode_id || artwork.qr_id || artwork.id || '')
}

function artworkImage(artwork) {
  return artwork.image_url || artwork.image || ''
}

function renderRecordData(artwork) {
  recordFields.replaceChildren()
  Object.entries(artwork).forEach(([key, value]) => {
    const term = document.createElement('dt')
    term.textContent = key
    const detail = document.createElement('dd')
    detail.textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2) ?? ''
    recordFields.append(term, detail)
  })
  recordData.hidden = false
}

function selectArtwork(artwork) {
  selectedId = artworkId(artwork)
  editorHeading.textContent = artwork.title || 'Untitled artwork'
  editorTitle.value = artwork.title || ''
  editorDescription.value = artwork.description || ''
  editorArtist.value = artwork.artist || ''
  editorStudentClass.value = artwork.student_class || ''
  editorStudentBatch.value = artwork.student_batch || ''
  editorTourOrder.value = artwork.tour_order ?? ''
  editorImage.value = ''
  editor.hidden = false
  editorEmpty.hidden = true
  editorStatus.textContent = ''
  const imageUrl = artworkImage(artwork)
  currentImageWrap.hidden = !imageUrl
  if (imageUrl) {
    currentImage.src = imageUrl
    currentImage.onerror = () => { currentImageWrap.hidden = true }
  } else {
    currentImage.removeAttribute('src')
  }
  renderRecordData(artwork)
  renderArtworkList()
}

function renderArtworkList() {
  const query = artworkSearch.value.trim().toLowerCase()
  const filtered = artworks.filter((artwork) => {
    const searchable = `${artworkId(artwork)} ${artwork.title || ''} ${artwork.description || ''} ${artwork.artist || ''} ${artwork.student_class || ''} ${artwork.student_batch || ''}`.toLowerCase()
    return searchable.includes(query)
  })
  artworkList.replaceChildren()

  if (!filtered.length) {
    const empty = document.createElement('p')
    empty.className = 'empty-state'
    empty.textContent = artworks.length ? 'No records match this search.' : 'The archive has no artwork yet.'
    artworkList.append(empty)
    return
  }

  filtered.forEach((artwork) => {
    const button = document.createElement('button')
    button.className = 'record-option'
    button.type = 'button'
    button.setAttribute('aria-pressed', String(artworkId(artwork) === selectedId))
    const imageUrl = artworkImage(artwork)
    if (imageUrl) {
      const image = document.createElement('img')
      image.src = imageUrl
      image.alt = ''
      image.loading = 'lazy'
      button.append(image)
    }

    const copy = document.createElement('span')
    copy.className = 'record-option-copy'
    const title = document.createElement('strong')
    title.textContent = artwork.title || 'Untitled artwork'
    const id = document.createElement('small')
    id.textContent = artworkId(artwork) || 'No artwork ID'
    copy.append(title, id)
    button.append(copy)
    button.addEventListener('click', () => selectArtwork(artwork))
    artworkList.append(button)
  })
}

async function loadArtworks() {
  showStatus(archiveStatus, 'Loading archive…')
  const response = await fetch('/api/admin/artworks', { cache: 'no-store' })
  const result = await readResponse(response)
  if (!response.ok) throw new Error(result.error || `Could not load artwork (${response.status}).`)
  const records = Array.isArray(result) ? result : result.artworks
  if (!Array.isArray(records)) throw new Error('The artwork service returned an invalid list.')

  artworks = records
  artworkCount.textContent = String(artworks.length)
  showStatus(archiveStatus, 'Archive is up to date.')
  renderArtworkList()
  const selected = artworks.find((artwork) => artworkId(artwork) === selectedId)
  if (selected) selectArtwork(selected)
}

async function showDashboard() {
  loginPanel.hidden = true
  dashboard.hidden = false
  const entranceQr = document.querySelector('#entrance-qr')
  if (!entranceQr.hasChildNodes()) {
    if (window.QRCode) {
      new window.QRCode(entranceQr, { text: `${window.location.origin}/`, width: 200, height: 200 })
    } else {
      showStatus(document.querySelector('#entrance-qr-status'), 'The QR generator could not load. Check your connection and reload.', true)
    }
  }
  try {
    await loadArtworks()
  } catch (error) {
    showStatus(archiveStatus, error instanceof Error ? error.message : 'Could not load the archive.', true)
  }
}

document.querySelector('#download-entrance-qr').addEventListener('click', () => {
  const canvas = document.querySelector('#entrance-qr canvas')
  const image = document.querySelector('#entrance-qr img')
  const source = canvas ? canvas.toDataURL('image/png') : image?.src
  if (!source) {
    showStatus(document.querySelector('#entrance-qr-status'), 'The QR code is not ready. Reload and try again.', true)
    return
  }
  const link = document.createElement('a')
  link.href = source
  link.download = 'qrag-entrance-qr.png'
  link.click()
})

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault()
  showStatus(loginStatus, 'Signing in…')
  const password = new FormData(loginForm).get('password')
  loginForm.reset()
  try {
    const response = await fetch('/api/admin/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    })

    document.querySelector('#password-form').addEventListener('submit', async (event) => {
      event.preventDefault()
      const form = event.currentTarget
      const status = document.querySelector('#password-status')
      const values = new FormData(form)
      const currentPassword = values.get('currentPassword')
      const newPassword = values.get('newPassword')
      showStatus(status, 'Changing password…')
      try {
        const response = await fetch('/api/admin/password', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ currentPassword, newPassword }),
        })
        const result = await readResponse(response)
        if (!response.ok) throw new Error(result.error || 'Password change failed.')
        form.reset()
        dashboard.hidden = true
        loginPanel.hidden = false
        artworks = []
        selectedId = ''
        showStatus(loginStatus, 'Password changed. Sign in again.')
      } catch (error) {
        showStatus(status, error instanceof Error ? error.message : 'Password change failed.', true)
      }
    })
    const result = await readResponse(response)
    if (!response.ok) throw new Error(result.error || 'Sign-in failed.')
    loginForm.reset()
    await showDashboard()
  } catch (error) {
    showStatus(loginStatus, error instanceof Error ? error.message : 'Sign-in failed.', true)
  }
})

editor.addEventListener('submit', async (event) => {
  event.preventDefault()
  if (!selectedId) return

  const submitButton = document.querySelector('#save-artwork')
  submitButton.disabled = true
  showStatus(editorStatus, 'Saving changes…')
  try {
    const formData = new FormData()
    formData.set('title', editorTitle.value.trim())
    formData.set('description', editorDescription.value.trim())
    formData.set('artist', editorArtist.value.trim())
    formData.set('student_class', editorStudentClass.value.trim())
    formData.set('student_batch', editorStudentBatch.value.trim())
    formData.set('tour_order', editorTourOrder.value)
    const file = editorImage.files?.[0]
    if (file) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        throw new Error('Choose a JPEG, PNG, or WebP image.')
      }
      formData.set('image', await compressImage(file), `${file.name.replace(/\.[^.]+$/, '') || 'artwork'}.jpg`)
    }

    const response = await fetch(`/api/admin/artworks?id=${encodeURIComponent(selectedId)}`, {
      method: 'PUT',
      body: formData,
    })
    const result = await readResponse(response)
    if (!response.ok) throw new Error(result.error || `Update failed (${response.status}).`)
    showStatus(editorStatus, 'Artwork updated.')
    await loadArtworks()
  } catch (error) {
    showStatus(editorStatus, error instanceof Error ? error.message : 'Artwork could not be updated.', true)
  } finally {
    submitButton.disabled = false
  }
})

async function compressImage(file) {
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image()
      element.onload = () => resolve(element)
      element.onerror = () => reject(new Error('This image could not be opened.'))
      element.src = objectUrl
    })
    const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Your browser could not prepare the image.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82))
    if (!blob) throw new Error('Your browser could not compress the image.')
    return new File([blob], 'artwork.jpg', { type: 'image/jpeg' })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

artworkSearch.addEventListener('input', renderArtworkList)

logoutButton.addEventListener('click', async () => {
  try {
    const response = await fetch('/api/admin/session', { method: 'DELETE' })
    const result = await readResponse(response)
    if (!response.ok) throw new Error(result.error || 'Sign-out failed.')
  } catch (error) {
    showStatus(archiveStatus, error instanceof Error ? error.message : 'Sign-out failed.', true)
    return
  }
  dashboard.hidden = true
  loginPanel.hidden = false
  artworks = []
  selectedId = ''
  showStatus(loginStatus, 'You have signed out.')
})

;(async () => {
  try {
    const response = await fetch('/api/admin/session', { cache: 'no-store' })
    const result = await readResponse(response)
    if (response.status === 503) {
      showStatus(loginStatus, result.error, true)
      return
    }
    if (result.authenticated) await showDashboard()
  } catch (error) {
    showStatus(loginStatus, error instanceof Error ? error.message : 'Admin sign-in is unavailable.', true)
  }
})()
