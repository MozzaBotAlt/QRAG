'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Camera, CircleHelp, Menu, ScanLine, X } from 'lucide-react'

type Artwork = { id: string; title: string; artist: string; year: string; medium: string; description: string; image: string; accent: string }
type ScannerMode = 'jsqr' | 'native'
type BarcodeDetectorLike = {
  new (options?: { formats: string[] }): {
    detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>
  }
}
type QRScannerWindow = Window & {
  jsQR?: (data: Uint8ClampedArray, width: number, height: number) => { data: string } | null
  BarcodeDetector?: BarcodeDetectorLike
}

let jsQrPromise: Promise<void> | null = null

function loadJsQr() {
  const scanner = window as QRScannerWindow
  if (scanner.jsQR) return Promise.resolve()
  if (!jsQrPromise) {
    jsQrPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'
      script.async = true
      const timeout = window.setTimeout(() => reject(new Error('QR scanner library timed out.')), 10000)
      script.onload = () => {
        window.clearTimeout(timeout)
        if (scanner.jsQR) resolve()
        else reject(new Error('QR scanner library did not initialize.'))
      }
      script.onerror = () => {
        window.clearTimeout(timeout)
        reject(new Error('QR scanner library could not be loaded.'))
      }
      document.head.appendChild(script)
    }).catch((error: unknown) => {
      jsQrPromise = null
      throw error
    })
  }
  return jsQrPromise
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
  return content
}

const fallbackArt: Artwork[] = [
  { id: 'QAW-001', title: 'Blue Hour, Reassembled', artist: 'Mina Okafor', year: '2024', medium: 'Pigment, acrylic, found light', description: 'A study in the quiet tension between geometry and gesture. Okafor layers color like a signal searching for its source.', image: '/art-aurora.png', accent: 'cyan' },
  { id: 'QAW-002', title: 'Soft Systems', artist: 'Jules Renard', year: '2023', medium: 'Ink, oil stick on canvas', description: 'A visual conversation between precise marks and instinctive movement, made for the spaces in between.', image: '/art-echo.png', accent: 'coral' },
  { id: 'QAW-003', title: 'Tidal Memory', artist: 'Aya Watanabe', year: '2025', medium: 'Screenprint, digital collage', description: 'Watanabe maps the rhythm of a changing coastline through saturated color and repeating organic forms.', image: '/art-tide.png', accent: 'lime' },
]

export default function Page() {
  const [artworks, setArtworks] = useState<Artwork[]>(fallbackArt)
  const [selected, setSelected] = useState<Artwork | null>(null)
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const [cameraMessage, setCameraMessage] = useState('')
  const [scannerMode, setScannerMode] = useState<ScannerMode>('jsqr')
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  async function lookup(value: string) {
    const clean = getScannedId(value)
    if (!clean) return
    setMessage('Querying the archive…')
    try {
      const response = await fetch(`/api/artworks?id=${encodeURIComponent(clean)}`)
      if (!response.ok) throw new Error('Not found')
      const result = await response.json()
      const artwork: Artwork = {
        id: result.qr_id || result.id,
        title: result.title,
        artist: result.artist || 'Student artist',
        year: result.year || '',
        medium: result.medium || '',
        description: result.description || '',
        image: result.image_url || result.image,
        accent: result.accent || 'cyan',
      }
      setSelected(artwork)
      setMessage('Artwork identified.')
    } catch {
      setMessage('No artwork matched that code. Check the QR ID and try again.')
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
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      })
      let mode: ScannerMode = 'jsqr'
      try {
        await loadJsQr()
      } catch (error) {
        if (!(window as QRScannerWindow).BarcodeDetector) {
          stream.getTracks().forEach((track) => track.stop())
          throw error
        }
        mode = 'native'
      }
      streamRef.current = stream
      setScannerMode(mode)
      setCameraOpen(true)
      setCameraMessage('Point your camera at a QR code.')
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
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })
    const scanner = window as QRScannerWindow
    const Detector = scanner.BarcodeDetector
    let detector: { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } | null = null
    try {
      if (scannerMode === 'native' && Detector) detector = new Detector({ formats: ['qr_code'] })
    } catch {
      stopCamera()
      setCameraMessage('This browser could not initialize QR scanning. Try entering the work ID below.')
      return
    }
    if (scannerMode === 'jsqr' && !context) {
      stopCamera()
      setCameraMessage('This browser could not initialize the QR scanner. Try entering the work ID below.')
      return
    }

    const handleCode = (value: string) => {
      setCode(getScannedId(value))
      stopCamera()
      lookup(value)
    }

    const scan = async () => {
      if (!active) return
      const video = videoRef.current
      if (video && video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
        const now = performance.now()
        if (now - lastScan >= 120) {
          lastScan = now
          try {
            if (scannerMode === 'jsqr' && scanner.jsQR && context) {
              const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight))
              const width = Math.max(1, Math.round(video.videoWidth * scale))
              const height = Math.max(1, Math.round(video.videoHeight * scale))
              if (canvas.width !== width || canvas.height !== height) {
                canvas.width = width
                canvas.height = height
              }
              context.drawImage(video, 0, 0, canvas.width, canvas.height)
              const image = context.getImageData(0, 0, canvas.width, canvas.height)
              const code = scanner.jsQR(image.data, image.width, image.height)
              if (code?.data) return handleCode(code.data)
            } else if (detector) {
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
  }, [cameraOpen, scannerMode])

  useEffect(() => {
    const video = videoRef.current
    if (!cameraOpen || !video || !streamRef.current) return
    video.srcObject = streamRef.current
    void video.play().catch(() => {
      setCameraMessage('Camera is active but video could not start. Check browser permissions and try again.')
    })
  }, [cameraOpen])

  useEffect(() => () => { streamRef.current?.getTracks().forEach((track) => track.stop()) }, [])

  return (
    <main className="site-shell">
      <header className="topbar">
        <a href="#top" className="wordmark" aria-label="QR Art World home"><span className="mark">/</span><span>QR ART<br /><b>WORLD</b></span></a>
        <nav className={menuOpen ? 'nav-links is-open' : 'nav-links'} aria-label="Primary navigation">
          <a href="#scan" onClick={() => setMenuOpen(false)}>Scan a work</a>
          <a href="#gallery" onClick={() => setMenuOpen(false)}>The archive</a>
          <a href="/upload.html" onClick={() => setMenuOpen(false)}>Add artwork</a>
          <a href="#about" onClick={() => setMenuOpen(false)}>About</a>
        </nav>
        <button className="menu-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation">{menuOpen ? <X /> : <Menu />}</button>
      </header>

      <section id="top" className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="status-dot" /> DIGITAL ART INDEX / 01</p>
          <h1>Every work<br /><em>has a signal.</em></h1>
          <p className="hero-intro">Scan the mark. Meet the maker. QR Art World connects the art on your wall to the story behind it.</p>
          <a className="text-link" href="#scan">Enter the archive <ArrowUpRight /></a>
        </div>
        <div className="hero-orbit" aria-hidden="true"><div className="orbit-ring ring-one" /><div className="orbit-ring ring-two" /><div className="orbit-core"><ScanLine /></div><span>SCAN<br />TO<br />KNOW</span></div>
        <div className="hero-index">001<br /><span>NEW VISIONS<br />IN PUBLIC VIEW</span></div>
      </section>

      <section id="scan" className="scanner-section">
        <div className="section-label"><span>01</span><span>IDENTIFY A WORK</span></div>
        <div className="scanner-grid">
          <div className="scanner-card">
            <div className="scanner-visual"><div className="scan-corners" /><div className="scan-line" /><Camera /><button className="camera-trigger" onClick={startCamera} disabled={cameraStarting || cameraOpen} type="button">{cameraStarting ? 'STARTING…' : 'USE CAMERA'}</button></div>
            {!cameraOpen && cameraMessage && <p className="form-message" role="status">{cameraMessage}</p>}
            <div className="scanner-details"><div><p className="eyebrow">READY TO DISCOVER?</p><h2>Point your camera<br />at the QR mark.</h2></div><p className="scanner-note">Scan with your camera, or enter a work ID below. Camera scanning requires HTTPS or localhost.</p></div>
            <div className="lookup-row"><label htmlFor="art-code">WORK ID</label><input id="art-code" value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229) lookup(code) }} placeholder="QAW-001" /><button onClick={() => lookup(code)}>LOOK UP <ArrowUpRight /></button></div>
            {message && <p className="form-message" role="status">{message}</p>}
          </div>
          <aside className="how-it-works"><p className="eyebrow">HOW IT WORKS</p><div className="step"><span>01</span><p><b>SCAN</b><br />Find the QR mark beside a work.</p></div><div className="step"><span>02</span><p><b>CONNECT</b><br />The archive recognizes its unique ID.</p></div><div className="step"><span>03</span><p><b>LOOK CLOSER</b><br />Meet the artist and read the story.</p></div><div className="micro-note"><CircleHelp /> No app download. Just curiosity.</div></aside>
        </div>
      </section>

      <section id="gallery" className="gallery-section">
        <div className="section-heading"><div><p className="eyebrow">02 / THE ARCHIVE</p><h2>Recent signals</h2></div><p>Three works. Three voices.<br />One living collection.</p></div>
        <div className="art-grid">{artworks.map((art, index) => <button className={`art-card accent-${art.accent}`} key={art.id} onClick={() => setSelected(art)}><span className="art-number">0{index + 1}</span><img src={art.image} alt={art.title} /><span className="art-meta"><b>{art.title}</b><small>{art.artist} / {art.year}</small></span><ArrowUpRight className="card-arrow" /></button>)}</div>
      </section>

      <section id="about" className="about-section"><div className="section-label"><span>03</span><span>WHY THIS EXISTS</span></div><h2>Art should never<br /><em>lose its context.</em></h2><p>QR Art World is a small, open index for the people, process, and perspective hidden behind the finished image.</p><a className="text-link" href="#scan">Start exploring <ArrowUpRight /></a></section>

      <footer><a href="#top" className="wordmark"><span className="mark">/</span><span>QR ART<br /><b>WORLD</b></span></a><p>THE ARTWORK IS THE MESSAGE.<br />THE QR IS THE INVITATION.</p><span>© 2025 / QAW</span></footer>

      {cameraOpen && <div className="modal-backdrop" role="presentation"><article className="camera-modal" role="dialog" aria-modal="true" aria-label="Scan QR code"><button className="close-modal" onClick={stopCamera} aria-label="Close camera"><X /></button><video ref={videoRef} autoPlay muted playsInline /><p className="eyebrow">LIVE QR SCANNER</p><p>{cameraMessage}</p></article></div>}

      {selected && <div className="modal-backdrop" role="presentation" onClick={() => setSelected(null)}><article className="art-modal" role="dialog" aria-modal="true" aria-label={`${selected.title} by ${selected.artist}`} onClick={(e) => e.stopPropagation()}><button className="close-modal" onClick={() => setSelected(null)} aria-label="Close artwork details"><X /></button><img src={selected.image} alt={selected.title} /><div className="modal-copy"><p className="eyebrow">{selected.id} / ARTWORK IDENTIFIED</p><h2>{selected.title}</h2><p className="artist-name">{selected.artist} <span>/{selected.year}</span></p><p>{selected.description}</p><small>{selected.medium}</small></div></article></div>}
    </main>
  )
}
