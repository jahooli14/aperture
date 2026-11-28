import { describe, it, expect } from 'vitest'
import { friendlyAuthError } from './authErrors'

describe('friendlyAuthError', () => {
  it('never shows server text', () => {
    expect(friendlyAuthError('Token has expired or is invalid', 'verify')).toMatch(/code did not work/)
    expect(friendlyAuthError('email rate limit exceeded', 'send')).toMatch(/Too many/)
    expect(friendlyAuthError('Failed to fetch', 'send')).toMatch(/No connection/)
    expect(friendlyAuthError('Unable to validate email address: invalid format', 'send')).toMatch(/email/)
    expect(friendlyAuthError(undefined, 'google')).toMatch(/Google/)
  })
})
