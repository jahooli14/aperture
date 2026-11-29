/**
 * Validate a URL for use in `<a href>`.
 * Allows only `http:`, `https:`, and same-origin relative `/` paths (excluding `//` protocol-relative URLs).
 * Returns `undefined` for missing or unsafe URLs so React omits the `href` attribute.
 */
export function safeHref(url: string | null | undefined): string | undefined {
  if (!url || typeof url !== 'string') return undefined

  const trimmed = url.trim()
  if (!trimmed) return undefined

  // Reject ASCII control characters that browsers may strip when parsing schemes
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return undefined

  // Allow relative paths starting with a single '/' (not '//' or '/\')
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return undefined
    return trimmed
  }

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return trimmed
    }
    return undefined
  } catch {
    return undefined
  }
}
