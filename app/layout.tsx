import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { getSiteUrl } from '../lib/site-url'
import './globals.css'

const siteUrl = getSiteUrl()
const description = 'QRAG is a self-guided student art gallery. Scan an artwork QR code or barcode to discover its story.'

export const metadata: Metadata = {
  ...(siteUrl ? { metadataBase: siteUrl, alternates: { canonical: '/' } } : {}),
  title: 'QRAG — Student Art Gallery Guide',
  description,
  openGraph: {
    type: 'website',
    siteName: 'QRAG',
    title: 'QRAG — Student Art Gallery Guide',
    description,
    ...(siteUrl ? { url: '/' } : {}),
  },
  twitter: {
    card: 'summary',
    title: 'QRAG — Student Art Gallery Guide',
    description,
  },
  icons: {
    icon: [
      {
        url: '/mrsm.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/mrsm.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/mrsm.png',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'dark light',
  themeColor: '#06070b',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en" data-theme="dark">
      <head>
        <link rel="stylesheet" href="/intro.css" />
        <link rel="stylesheet" href="/theme.css" />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: 'QRAG',
          description,
          ...(siteUrl ? { url: siteUrl.href } : {}),
        }).replace(/</g, '\\u003c') }} />
      </head>
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
