'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Camera, CircleHelp, Menu, X } from 'lucide-react'
import ThemeToggle from '../components/theme-toggle'

type Artwork = { id: string; title: string; artist: string; year: string; medium: string; description: string; image: string; accent: string }
type ScannerMode = 'zxing' | 'native'
type BarcodeDetectorLike = {
  new (options?: { formats: string[] }): {
    detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>
  }
  getSupportedFormats?: () => Promise<string[]>
}
type ZXingReader = {
  decodeFromVideoElementContinuously: (
    video: HTMLVideoElement,
    callback: (result?: { getText: () => string }, error?: Error) => void,
  ) => Promise<void>
  reset: () => void
}
type QRScannerWindow = Window & {
  BarcodeDetector?: BarcodeDetectorLike
  ZXing?: { BrowserMultiFormatReader: new () => ZXingReader }
}

const CAMERA_START_TIMEOUT_MS = 20000
const NATIVE_BARCODE_FORMATS = [
  'qr_code',
  'code_128',
  'code_39',
  'code_93',
  'codabar',
  'ean_13',
  'ean_8',
  'upc_a',
  'upc_e',
  'itf',
  'pdf417',
  'data_matrix',
  'aztec',
]
let zxingPromise: Promise<void> | null = null

function loadZXing() {
  const scanner = window as QRScannerWindow
  if (scanner.ZXing?.BrowserMultiFormatReader) return Promise.resolve()
  if (!zxingPromise) {
    zxingPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js'
      script.async = true
      const timeout = window.setTimeout(() => reject(new Error('Barcode scanner library timed out.')), 10000)
      script.onload = () => {
        window.clearTimeout(timeout)
        if (scanner.ZXing?.BrowserMultiFormatReader) resolve()
        else reject(new Error('Barcode scanner library did not initialize.'))
      }
      script.onerror = () => {
        window.clearTimeout(timeout)
        reject(new Error('Barcode scanner library could not be loaded.'))
      }
      document.head.appendChild(script)
    }).catch((error: unknown) => {
      zxingPromise = null
      throw error
    })
  }
  return zxingPromise
}

function getScannedId(value: string) {
  const content = value.trim()
  try {
    const url = new URL(content, window.location.origin)
    const id = url.searchParams.get('id')
    if (id) return id
  } catch {
    // Non-URL QR contents can still be entered as a work ID.
  }
  const barcodeId = content.match(/^ARTWORK:(.+)$/i)?.[1]?.trim()
  if (barcodeId) return barcodeId
  return content
}

function toArtwork(result: Record<string, string>): Artwork {
  return {
    id: result.barcode_id || result.qr_id || result.id,
    title: result.title,
    artist: result.artist || 'Student artist',
    year: result.year || '',
    medium: result.medium || '',
    description: result.description || '',
    image: result.image_url || result.image,
    accent: result.accent || 'cyan',
  }
}

export default function Page() {
  const [artworks, setArtworks] = useState<Artwork[]>([])
  const [galleryStatus, setGalleryStatus] = useState('Loading the tour…')
  const [selected, setSelected] = useState<Artwork | null>(null)
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const [cameraMessage, setCameraMessage] = useState('')
  const [scannerMode, setScannerMode] = useState<ScannerMode>('zxing')
  const [nativeFormats, setNativeFormats] = useState<string[]>([])
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  useEffect(() => {
    const controller = new AbortController()
    async function loadTour() {
      try {
        const response = await fetch('/api/artworks', { signal: controller.signal, cache: 'no-store' })
        if (!response.ok) throw new Error('The gallery could not be loaded. Please try again later.')
        const result = await response.json()
        if (!Array.isArray(result)) throw new Error('The gallery returned an invalid tour.')
        const stops = result.map(toArtwork).filter((art) => art.id && art.title && art.image)
        setArtworks(stops)
        setGalleryStatus(stops.length ? '' : 'The tour has no artworks yet. Please check back soon.')
      } catch (error) {
        if (controller.signal.aborted) return
        console.error('Tour loading failed', error)
        setGalleryStatus(error instanceof Error ? error.message : 'The tour could not be loaded.')
      }
    }
    void loadTour()
    return () => controller.abort()
  }, [])

  async function lookup(value: string) {
    const clean = getScannedId(value)
    if (!clean) return
    setMessage('Querying the archive…')
    try {
      const response = await fetch(`/api/artworks?id=${encodeURIComponent(clean)}`)
      if (response.status === 404) throw new Error('No artwork matched that code. Check the QR ID and try again.')
      if (!response.ok) throw new Error('The artwork service is unavailable. Please try again.')
      const result = await response.json()
      const artwork = toArtwork(result)
      if (!artwork.id || !artwork.title || !artwork.image) throw new Error('The artwork record is incomplete.')
      setSelected(artwork)
      setMessage('Artwork identified.')
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Artwork lookup failed. Please try again.')
    }
  }

  function stopCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop())
    if (videoRef.current) videoRef.current.srcObject = null
    streamRef.current = null
    setCameraOpen(false)
    setCameraMessage('')
  }

  async function startCamera() {
    if (cameraStarting || cameraOpen) return
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setCameraMessage('Camera access requires HTTPS or localhost. Open this site securely, or enter the work ID below.')
      return
    }

    setCameraStarting(true)
    setCameraMessage('Requesting camera access…')
    try {
      const cameraRequest = navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      let permissionTimedOut = false
      let timeoutId = 0
      void cameraRequest.then((lateStream) => {
        if (permissionTimedOut) lateStream.getTracks().forEach((track) => track.stop())
      }, () => {})
      const stream = await Promise.race([
        cameraRequest,
        new Promise<never>((_, reject) => {
          timeoutId = window.setTimeout(() => {
            permissionTimedOut = true
            reject(new Error('Camera permission timed out. Check your browser’s camera permission, then try again.'))
          }, CAMERA_START_TIMEOUT_MS)
        }),
      ]).finally(() => window.clearTimeout(timeoutId))
      let mode: ScannerMode = 'zxing'
      let supportedFormats: string[] = []
      const Detector = (window as QRScannerWindow).BarcodeDetector
      if (Detector?.getSupportedFormats) {
        try {
          const availableFormats = await Detector.getSupportedFormats()
          supportedFormats = NATIVE_BARCODE_FORMATS.filter((format) => availableFormats.includes(format))
        } catch (error) {
          console.warn('Could not query native barcode formats; trying QR fallback.', error)
        }
      }

      if (supportedFormats.includes('qr_code')) {
        mode = 'native'
      } else {
        try {
          await loadZXing()
          if (!supportedFormats.length) supportedFormats = []
        } catch (error) {
          if (!supportedFormats.length) {
            stream.getTracks().forEach((track) => track.stop())
            throw error
          }
          console.warn('Using native barcode formats because the multi-format scanner could not load.', error)
          mode = 'native'
        }
      }
      streamRef.current = stream
      setNativeFormats(supportedFormats)
      setScannerMode(mode)
      setCameraOpen(true)
      setCameraMessage(mode === 'native'
        ? supportedFormats.includes('qr_code')
          ? 'Point your camera at a QR code or supported barcode.'
          : 'Point your camera at a supported barcode.'
        : 'Point your camera at a QR code or barcode.')
    } catch (error) {
      const errorName = error instanceof DOMException ? error.name : ''
      if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
        setCameraMessage('Camera access was denied. Allow camera permission in your browser settings, then try again.')
      } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
        setCameraMessage('No camera was found on this device.')
      } else {
        setCameraMessage(error instanceof Error ? error.message : 'Camera could not be started. Enter the work ID below.')
      }
    } finally {
      setCameraStarting(false)
    }
  }

  useEffect(() => {
    if (!cameraOpen) return
    let active = true
    let frame = 0
    let lastScan = 0
    let hasScanned = false
    const scanner = window as QRScannerWindow
    const Detector = scanner.BarcodeDetector
    const video = videoRef.current
    if (!video || !streamRef.current) return
    video.srcObject = streamRef.current
    void video.play().catch((error: unknown) => {
      console.error('Could not start camera preview', error)
      stopCamera()
      setCameraMessage('Camera is active but video could not start. Check browser permissions and try again.')
    })

    const handleCode = (value: string) => {
      if (hasScanned) return
      hasScanned = true
      setCode(getScannedId(value))
      stopCamera()
      lookup(value)
    }

    if (scannerMode === 'zxing') {
      const Reader = scanner.ZXing?.BrowserMultiFormatReader
      if (!Reader) {
        stopCamera()
        setCameraMessage('Barcode scanner could not initialize. Enter the artwork ID instead.')
        return
      }

      const reader = new Reader()
      reader.decodeFromVideoElementContinuously(video, (result, error) => {
        if (!active) return
        if (result) {
          handleCode(result.getText())
        } else if (error
          && !['NotFoundException', 'ChecksumException', 'FormatException', 'N', 'C', 'F'].includes(error.name)
          && !error.message.includes('No MultiFormat Readers were able to detect the code')) {
          console.warn('Barcode frame could not be decoded.', error)
        }
      }).catch((error: unknown) => {
        if (!active) return
        console.error('Barcode scanning stopped unexpectedly', error)
        stopCamera()
        setCameraMessage('Barcode scanning stopped. Try again or enter the artwork ID.')
      })

      return () => {
        active = false
        reader.reset()
      }
    }

    let detector: { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } | null = null
    try {
      if (scannerMode === 'native' && Detector) detector = new Detector({ formats: nativeFormats })
    } catch {
      stopCamera()
      setCameraMessage('This browser could not initialize barcode scanning. Try entering the artwork ID below.')
      return
    }
    const scan = async () => {
      if (!active) return
      if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const now = performance.now()
        if (now - lastScan >= 120) {
          lastScan = now
          try {
            if (detector) {
              const codes = await detector.detect(video)
              if (!active) return
              const value = codes[0]?.rawValue
              if (value) return handleCode(value)
            }
          } catch {
            // A transient frame read/decode failure should not stop the live scanner.
          }
        }
      }
      if (active) frame = requestAnimationFrame(scan)
    }
    frame = requestAnimationFrame(scan)
    return () => {
      active = false
      cancelAnimationFrame(frame)
    }
  }, [cameraOpen, nativeFormats, scannerMode])

  useEffect(() => () => { streamRef.current?.getTracks().forEach((track) => track.stop()) }, [])

  return (
    <main className="site-shell">
      <header className="topbar">
        <a href="#top" className="wordmark" aria-label="QR Art Gallery home">
          <span className="mark" aria-hidden="true">QR</span>
          <span className="wordmark-copy"><b>QRAG</b><small>QR Art Gallery</small></span>
        </a>
        <nav id="primary-navigation" className={menuOpen ? 'nav-links is-open' : 'nav-links'} aria-label="Primary navigation">
          <a href="#gallery" onClick={() => setMenuOpen(false)}>Tour stops</a>
          <a href="#scan" onClick={() => setMenuOpen(false)}>Scan a label</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>Our story</a>
          <ThemeToggle />
          <a href="/admin" onClick={() => setMenuOpen(false)}>Admin</a>
          <a className="nav-cta" href="/upload.html" onClick={() => setMenuOpen(false)}>Share your art <ArrowUpRight aria-hidden="true" /></a>
        </nav>
        <button className="menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} aria-controls="primary-navigation">{menuOpen ? <X /> : <Menu />}</button>
      </header>

      <section id="top" className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> YOUR GALLERY COMPANION</p>
          <h1>Take a closer look.<br /><em>Follow the stories.</em></h1>
          <p className="hero-intro">Welcome to QRAG. Begin your self-guided visit here, follow the stops through the gallery, and discover the story behind each artwork.</p>
          <div className="hero-actions">
            <a className="button button-primary" href="#gallery">Start the tour <ArrowUpRight aria-hidden="true" /></a>
            <a className="quiet-link" href="#scan">Already at an artwork? Scan its label</a>
          </div>
        </div>
        <div className="hero-artwork">
          <div className="hero-artwork-image"><img src="/art-aurora.png" alt="Colorful student artwork from the QRAG collection" /></div>
          <div className="hero-artwork-caption"><span className="artwork-stamp">FROM THE COLLECTION</span><strong>Every piece has a person behind it.</strong><span>Curiosity is a good place to start.</span></div>
          <span className="hero-note">MADE BY STUDENTS <span aria-hidden="true">·</span> SHARED WITH EVERYONE</span>
        </div>
      </section>

      <section id="scan" className="scanner-section">
        <div className="section-label"><span>01</span><span>FIND THE STORY</span></div>
        <div className="scanner-grid">
          <div className="scanner-card">
            <div className="scanner-visual"><div className="scan-corners" /><Camera aria-hidden="true" /><p>Ready when you are</p><button className="camera-trigger" onClick={startCamera} disabled={cameraStarting || cameraOpen} type="button">{cameraStarting ? 'Starting camera…' : 'Open camera'}</button></div>
            {!cameraOpen && cameraMessage && <p className="form-message" role="status">{cameraMessage}</p>}
            <div className="scanner-details"><div><p className="eyebrow">A LABEL IN FRONT OF YOU?</p><h2>Let’s find<br />the story.</h2></div><p className="scanner-note">Scan the QR code or barcode with your camera, or enter the artwork ID below. No special app needed.</p></div>
            <div className="lookup-row"><label htmlFor="art-code">ARTWORK ID</label><input id="art-code" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) lookup(code) }} placeholder="e.g. QAW-001" /><button onClick={() => lookup(code)}>Find artwork <ArrowUpRight aria-hidden="true" /></button></div>
            {message && <p className="form-message" role="status">{message}</p>}
          </div>
          <aside className="how-it-works"><p className="eyebrow">YOUR VISIT IN THREE STEPS</p><div className="step"><span>01</span><p><b>BEGIN</b><br />Choose the first stop below.</p></div><div className="step"><span>02</span><p><b>DISCOVER</b><br />Read the story or scan an artwork label.</p></div><div className="step"><span>03</span><p><b>CONTINUE</b><br />Follow the stops at your own pace.</p></div><div className="micro-note"><CircleHelp aria-hidden="true" /> No app download—just curiosity.</div></aside>
        </div>
      </section>

      <section id="gallery" className="gallery-section">
        <div className="section-heading"><div><p className="eyebrow">02 / YOUR GALLERY ROUTE</p><h2>Explore the stops</h2></div><p>Follow the route in order,<br />or choose a work that catches your eye.</p></div>
        {galleryStatus && <p role="status">{galleryStatus}</p>}
        <div className="art-grid">{artworks.map((art, index) => <button className={`art-card accent-${art.accent}`} key={art.id} onClick={() => setSelected(art)} aria-label={`Stop ${index + 1}: ${art.title} by ${art.artist}`}><span className="art-number">{String(index + 1).padStart(2, '0')}</span><img src={art.image} alt="" loading="lazy" /><span className="art-meta"><b>{art.title}</b><small>{art.artist}{art.year && <> <span aria-hidden="true">·</span> {art.year}</>}</small></span><ArrowUpRight className="card-arrow" aria-hidden="true" /></button>)}</div>
      </section>

      <section id="about" className="about-section"><div className="section-label"><span>03</span><span>WHY QRAG EXISTS</span></div><h2>Every artist<br />deserves to <em>be seen.</em></h2><p>QR Art Gallery keeps the people and process close to the work. A simple scan gives student artists a place to share what inspired them—and lets the rest of us look a little closer.</p><a className="quiet-link" href="/upload.html">Share your work <ArrowUpRight aria-hidden="true" /></a></section>

      <footer><a href="#top" className="wordmark" aria-label="QR Art Gallery home"><span className="mark" aria-hidden="true">QR</span><span className="wordmark-copy"><b>QRAG</b><small>QR Art Gallery</small></span></a><p>MADE BY STUDENTS.<br />SHARED WITH EVERYONE.</p><span>QRAG <span aria-hidden="true">·</span> QR ART GALLERY</span></footer>

      {cameraOpen && <div className="modal-backdrop" role="presentation"><article className="camera-modal" role="dialog" aria-modal="true" aria-label="Scan QR code"><button className="close-modal" onClick={stopCamera} aria-label="Close camera"><X /></button><video ref={videoRef} autoPlay muted playsInline /><p className="eyebrow">LIVE QR SCANNER</p><p>{cameraMessage}</p></article></div>}

      {selected && <div className="modal-backdrop" role="presentation" onClick={() => setSelected(null)}><article className="art-modal" role="dialog" aria-modal="true" aria-label={`${selected.title} by ${selected.artist}`} onClick={(e) => e.stopPropagation()}><button className="close-modal" onClick={() => setSelected(null)} aria-label="Close artwork details"><X /></button><img src={selected.image} alt={selected.title} /><div className="modal-copy"><p className="eyebrow">{artworks.findIndex((art) => art.id === selected.id) >= 0 ? `STOP ${artworks.findIndex((art) => art.id === selected.id) + 1} OF ${artworks.length}` : 'ARTWORK IDENTIFIED'}</p><h2>{selected.title}</h2><p className="artist-name">{selected.artist} {selected.year && <span>/{selected.year}</span>}</p><p>{selected.description || 'No description provided.'}</p><small>{selected.medium}</small>{artworks.findIndex((art) => art.id === selected.id) >= 0 && artworks.findIndex((art) => art.id === selected.id) < artworks.length - 1 && <button className="button button-primary" type="button" onClick={() => setSelected(artworks[artworks.findIndex((art) => art.id === selected.id) + 1])}>Next stop <ArrowUpRight aria-hidden="true" /></button>}</div></article></div>}
    </main>
  )
}
