const DEFAULT_BACKEND_URL = 'https://gapim.onrender.com/api/artworks'

export function getArtworksBackendUrl() {
  const configuredUrl = process.env.ART_BACKEND_URL?.trim() || DEFAULT_BACKEND_URL
  const url = new URL(configuredUrl)
  if (url.pathname === '/') url.pathname = '/api/artworks'
  return url
}
