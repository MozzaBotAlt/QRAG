'use client'

import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Camera, ScanLine, X } from 'lucide-react'

type Artwork = { id: string; title: string; artist: string; studentClass: string; studentBatch: string; year: string; medium: string; description: string; image: string; accent: string }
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
    studentClass: result.student_class || '',
    studentBatch: result.student_batch || '',
    year: result.year || '',
    medium: result.medium || '',
    description: result.description || '',
    image: result.image_url || result.image,
    accent: result.accent || 'cyan',
  }
}

export default function Page() {
  const [selected, setSelected] = useState<Artwork | null>(null)
  const [code, setCode] = useState('')
  const [message, setMessage] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const [cameraMessage, setCameraMessage] = useState('')
  const [scannerMode, setScannerMode] = useState<ScannerMode>('zxing')
  const [nativeFormats, setNativeFormats] = useState<string[]>([])
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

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

      if (supportedFormats.includes('qr_code') && supportedFormats.includes('code_128')) {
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
        ? supportedFormats.includes('qr_code') && supportedFormats.includes('code_128')
          ? 'Point your camera at a QR code or supported barcode.'
          : 'Point your camera at a supported code. If it is not recognized, enter the artwork ID instead.'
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
    <main className="scanner-home">
      <header className="scanner-header">
        <a href="/" className="scanner-brand" aria-label="QR Art Gallery home">
          <span className="scanner-brand-mark" aria-hidden="true">QR</span>
          <span><b>QRAG</b><small>QR ART GALLERY</small></span>
        </a>
        <a className="scanner-admin" href="/admin">Admin <ArrowUpRight aria-hidden="true" /></a>
      </header>

      <section className="scanner-content" aria-labelledby="scanner-heading">
        <p className="scanner-kicker"><span /> YOUR DIGITAL GALLERY GUIDE</p>
        <h1 id="scanner-heading">Every artwork has<br /><em>a story.</em></h1>
        <p className="scanner-intro">QRAG is a self-guided student art gallery. Scan the QR code or barcode beside an artwork to discover its story.</p>

        <div className="scanner-panel">
          <div className="scanner-panel-heading">
            <div><p className="scanner-panel-label">READY TO EXPLORE?</p><h2>Scan an artwork</h2></div>
            <ScanLine aria-hidden="true" />
          </div>
          <div className="scanner-frame">
            <span className="scanner-frame-corner top-left" /><span className="scanner-frame-corner top-right" /><span className="scanner-frame-corner bottom-left" /><span className="scanner-frame-corner bottom-right" />
            <Camera aria-hidden="true" />
            <p>Point your camera at the artwork label</p>
            <button className="scanner-open" onClick={startCamera} disabled={cameraStarting || cameraOpen} type="button">{cameraStarting ? 'Starting camera…' : 'Open camera'} <ArrowUpRight aria-hidden="true" /></button>
          </div>
          {!cameraOpen && cameraMessage && <p className="form-message" role="status">{cameraMessage}</p>}
          <form className="scanner-lookup" onSubmit={(event) => { event.preventDefault(); void lookup(code) }}>
            <label htmlFor="art-code">Or enter an artwork ID</label>
            <div><input id="art-code" value={code} onChange={(event) => setCode(event.target.value)} placeholder="Enter artwork ID" required /><button type="submit">Find <ArrowUpRight aria-hidden="true" /></button></div>
          </form>
          {message && <p className="form-message" role="status">{message}</p>}
        </div>
        <p className="scanner-privacy">No app needed. Your camera frames stay on your device.</p>
      </section>

      <footer className="scanner-footer"><span>QRAG <span aria-hidden="true">·</span> QR ART GALLERY</span><span>MADE BY STUDENTS, SHARED WITH EVERYONE.</span></footer>

      {cameraOpen && <div className="modal-backdrop" role="presentation"><article className="camera-modal" role="dialog" aria-modal="true" aria-label="Scan QR code"><button className="close-modal" onClick={stopCamera} aria-label="Close camera"><X /></button><video ref={videoRef} autoPlay muted playsInline /><p className="eyebrow">LIVE QR SCANNER</p><p>{cameraMessage}</p></article></div>}

      {selected && <div className="modal-backdrop" role="presentation" onClick={() => setSelected(null)}><article className="art-modal" role="dialog" aria-modal="true" aria-label={`${selected.title} by ${selected.artist}`} onClick={(e) => e.stopPropagation()}><button className="close-modal" onClick={() => setSelected(null)} aria-label="Close artwork details"><X /></button><img src={selected.image} alt={selected.title} /><div className="modal-copy"><p className="eyebrow">ARTWORK IDENTIFIED</p><h2>{selected.title}</h2><p className="artist-name">{selected.artist} {selected.year && <span>/{selected.year}</span>}</p>{(selected.studentClass || selected.studentBatch) && <p>{[selected.studentClass && `Class: ${selected.studentClass}`, selected.studentBatch && `Batch: ${selected.studentBatch}`].filter(Boolean).join(' · ')}</p>}<p>{selected.description || 'No description provided.'}</p><small>{selected.medium}</small></div></article></div>}
    </main>
  )
}
