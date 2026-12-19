/**
 * Stateless HMAC-SHA256 share tokens for private "audience of one" links
 * (`/listen/:token` and `/piece/:token`).
 *
 * Format: `${base64url(id)}.${hmacSha256(`${kind}:${id}`, key).slice(0, 22)}`
 * Zero DB tables or migrations required.
 */

import { createHmac, timingSafeEqual } from 'node:crypto'

export type ShareKind = 'episode' | 'piece'

const SIG_LEN = 22
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/

function resolveSecret(secret?: string): string {
  return (
    secret ||
    process.env.VENN_SHARE_SECRET ||
    process.env.CRON_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    'dev-share-secret'
  )
}

function sign(kind: ShareKind, id: string, key: string): string {
  return createHmac('sha256', key)
    .update(`${kind}:${id}`)
    .digest('base64url')
    .slice(0, SIG_LEN)
}

export function createShareToken(kind: ShareKind, id: string, secret?: string): string {
  const key = resolveSecret(secret)
  const payload = Buffer.from(id, 'utf8').toString('base64url')
  const sig = sign(kind, id, key)
  return `${payload}.${sig}`
}

export function verifyShareToken(kind: ShareKind, token: string, secret?: string): string | null {
  if (typeof token !== 'string' || !token) return null
  const parts = token.split('.')
  if (parts.length !== 2) return null

  const [payload, sig] = parts
  if (!payload || !sig || sig.length !== SIG_LEN) return null
  if (!BASE64URL_RE.test(payload) || !BASE64URL_RE.test(sig)) return null

  let id: string
  try {
    id = Buffer.from(payload, 'base64url').toString('utf8')
  } catch {
    return null
  }
  if (!id) return null

  // Reject non-canonical base64url encodings of the same bytes.
  if (Buffer.from(id, 'utf8').toString('base64url') !== payload) return null

  const key = resolveSecret(secret)
  const expected = sign(kind, id, key)

  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length) return null

  return timingSafeEqual(a, b) ? id : null
}
