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
      key: '12345678900',
      receiverName: 'Pessoa de Teste',
      receiverCity: 'Sao Paulo',
      description: 'Apoio ao projeto ResumoSelect',
    })
    expect(payload).toContain('0014BR.GOV.BCB.PIX011112345678900')
    expect(payload).toContain('5915PESSOA DE TESTE')
    expect(payload).toContain('6009SAO PAULO')
    expect(payload).not.toContain('54')
    expect(payload.slice(-4)).toBe(expectedCrc(payload.slice(0, -4)))
  })
})
