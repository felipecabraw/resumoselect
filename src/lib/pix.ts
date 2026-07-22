function field(id: string, value: string) {
  return `${id}${String(value.length).padStart(2, '0')}${value}`
}

function normalized(value: string, maxLength: number) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9 $%*+\-./:]/g, '')
    .trim()
    .toUpperCase()
    .slice(0, maxLength)
}

function crc16(payload: string) {
  let crc = 0xffff
  for (const character of new TextEncoder().encode(payload)) {
    crc ^= character << 8
    for (let bit = 0; bit < 8; bit += 1) crc = (crc & 0x8000) !== 0 ? (crc << 1) ^ 0x1021 : crc << 1
    crc &= 0xffff
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function createPixPayload({
  key,
  receiverName,
  receiverCity,
  description,
}: {
  key: string
  receiverName: string
  receiverCity: string
  description?: string
}) {
  if (!key.trim() || !receiverName.trim() || !receiverCity.trim()) return ''
  const merchantAccount = field('00', 'BR.GOV.BCB.PIX') + field('01', key.trim()) + (description ? field('02', normalized(description, 72)) : '')
  const additionalData = field('05', '***')
  const partial = [
    field('00', '01'),
    field('26', merchantAccount),
    field('52', '0000'),
    field('53', '986'),
    field('58', 'BR'),
    field('59', normalized(receiverName, 25)),
    field('60', normalized(receiverCity, 15)),
    field('62', additionalData),
    '6304',
  ].join('')
  return `${partial}${crc16(partial)}`
}
