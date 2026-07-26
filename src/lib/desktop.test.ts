import { describe, expect, it } from 'vitest'

import { isLicenseAccessDenied } from './desktop'

describe('desktop license errors', () => {
  it('recognizes native license denials returned as strings or errors', () => {
    expect(isLicenseAccessDenied('license_access_denied:expired')).toBe(true)
    expect(isLicenseAccessDenied(new Error('license_access_denied:clock_rollback'))).toBe(true)
    expect(isLicenseAccessDenied(new Error('Falha ao salvar: license_access_denied:missing'))).toBe(true)
  })

  it('does not hide unrelated persistence failures', () => {
    expect(isLicenseAccessDenied('database_locked')).toBe(false)
    expect(isLicenseAccessDenied(new Error('license_access_denied_extra'))).toBe(false)
    expect(isLicenseAccessDenied({ message: 'license_access_denied:expired' })).toBe(false)
  })
})
