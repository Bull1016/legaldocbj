import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { Inter, Fraunces } from 'next/font/google'
import { Toaster } from '@/components/ui/sonner'
import './globals.css'
import { SITE_DESCRIPTION, SITE_NAME, siteUrl } from '@/lib/seo'

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
})

const fraunces = Fraunces({
  subsets: ['latin'],
  variable: '--font-fraunces',
  display: 'swap',
})

export const metadata: Metadata = {
  // URL absolues des balises Open Graph, du canonique et du sitemap.
  metadataBase: new URL(siteUrl()),
  title: {
    default: 'LegalDoc BJ — Créez et gérez votre entreprise au Bénin',
    template: '%s — LegalDoc BJ',
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  openGraph: {
    type: 'website',
    locale: 'fr_BJ',
    siteName: SITE_NAME,
    title: 'LegalDoc BJ — Créez et gérez votre entreprise au Bénin',
    description: SITE_DESCRIPTION,
  },
  twitter: { card: 'summary_large_image' },
  // Search Console : jeton de vérification (balise meta), facultatif.
  ...(process.env.GOOGLE_SITE_VERIFICATION
    ? { verification: { google: process.env.GOOGLE_SITE_VERIFICATION } }
    : {}),
  icons: {
    icon: '/compliant.svg',
    shortcut: '/compliant.svg',
    apple: '/compliant.svg',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light dark',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f7f8fb' },
    { media: '(prefers-color-scheme: dark)', color: '#141a29' },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fr" className={`${inter.variable} ${fraunces.variable} bg-background`}>
      <body className="font-sans antialiased">
        {children}
        <Toaster />
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
