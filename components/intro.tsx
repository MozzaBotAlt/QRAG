'use client'

import { useEffect, useState } from 'react'

export default function Intro() {
  const [visible, setVisible] = useState(true)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVisible(false)
      return
    }

    const timeout = window.setTimeout(() => setVisible(false), 1700)
    return () => window.clearTimeout(timeout)
  }, [])

  if (!visible) return null

  return (
    <div className="intro" aria-label="QR Art Gallery" aria-hidden="true">
      <div className="intro-brand">
        <span className="brand-mark" aria-hidden="true">M</span>
        <span className="brand-name">MozzaBot</span>
      </div>
    </div>
  )
}
