import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import Intro from '../components/intro'
import './globals.css'

export const metadata: Metadata = {
  title: 'QRAG — QR Art Gallery',
  description: 'A welcoming gallery for student artists. Meet the maker and discover the story behind each work.',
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
  themeColor: '#121915',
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
      </head>
      <body className="antialiased">
        <Intro />
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
