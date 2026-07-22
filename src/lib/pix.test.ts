import { describe, expect, it } from 'vitest'
import { createPixPayload } from './pix'

function expectedCrc(payloadWithoutChecksum: string) {
  let crc = 0xffff
  for (const character of new TextEncoder().encode(payloadWithoutChecksum)) {
    crc ^= character << 8
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) !== 0 ? (crc << 1) ^ 0x1021 : crc << 1
    crc &= 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

describe('createPixPayload', () => {
  it('creates a valid donation payload without a fixed amount', () => {
    const payload = createPixPayload({
      key: '04864817430',
      receiverName: 'Felipe Cabral Fagundes Bezerra',
      receiverCity: 'Natal/RN',
      description: 'Apoio ao projeto ResumoSelect',
    })
    expect(payload).toContain('0014BR.GOV.BCB.PIX011104864817430')
    expect(payload).toContain('5925FELIPE CABRAL FAGUNDES B')
    expect(payload).toContain('6008NATAL/RN')
    expect(payload).not.toContain('54')
    expect(payload.slice(-4)).toBe(expectedCrc(payload.slice(0, -4)))
  })
})
