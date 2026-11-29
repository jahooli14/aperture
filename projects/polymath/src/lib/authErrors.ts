/** Plain words for the things that go wrong, never the raw server text. */
export function friendlyAuthError(raw: string | undefined, during: 'send' | 'verify' | 'google'): string {
  const m = (raw ?? '').toLowerCase()
  if (m.includes('rate limit') || m.includes('too many') || (m.includes('after') && m.includes('seconds'))) {
    return 'Too many tries. Give it a minute and try again.'
  }
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('load failed')) {
    return 'No connection. Check your internet and try again.'
  }
  if (during === 'verify') return 'That code did not work. It may have expired. Ask for a new one.'
  if (m.includes('email') && (m.includes('invalid') || m.includes('valid'))) {
    return 'That email does not look right. Check it and try again.'
  }
  if (during === 'google') return 'Google sign-in did not work. Try the email code instead.'
  return 'Could not send the code. Try again in a moment.'
}
