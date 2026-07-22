export type TextFormat = {
  bold?: boolean
  italic?: boolean
  color?: string
}

export type TextAppearance = {
  color?: string
  fontWeight?: 700
  fontStyle?: 'italic'
}

function escapeText(content: string) {
  return content
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
}

export function getTextAppearance(html?: string): TextAppearance {
  if (!html) return {}
  const bold = /<(?:b|strong)\b/i.test(html) || /font-weight\s*:\s*(?:bold|[6-9]00)/i.test(html)
  const italic = /<(?:i|em)\b/i.test(html) || /font-style\s*:\s*italic/i.test(html)
  const color = html.match(/(?:^|[;"'])\s*color\s*:\s*(#[0-9a-f]{3,8})/i)?.[1]

  return {
    ...(color ? { color } : {}),
    ...(bold ? { fontWeight: 700 as const } : {}),
    ...(italic ? { fontStyle: 'italic' as const } : {}),
  }
}

export function buildFormattedHtml(content: string, currentHtml: string | undefined, format: TextFormat) {
  const current = getTextAppearance(currentHtml)
  const bold = format.bold ?? current.fontWeight === 700
  const italic = format.italic ?? current.fontStyle === 'italic'
  const color = format.color !== undefined ? format.color : current.color
  const styles = [
    color ? `color: ${color}` : '',
    bold ? 'font-weight: 700' : '',
    italic ? 'font-style: italic' : '',
  ].filter(Boolean).join('; ')

  return `<p${styles ? ` style="${styles}"` : ''}>${escapeText(content)}</p>`
}
