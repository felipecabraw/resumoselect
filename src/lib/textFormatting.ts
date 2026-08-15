import DOMPurify from 'dompurify'

export type TextFormat = {
  bold?: boolean
  italic?: boolean
  color?: string
  highlight?: string
}

export type TextAppearance = {
  color?: string
  backgroundColor?: string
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
  const backgroundColor = html.match(/background-color\s*:\s*(#[0-9a-f]{3,8})/i)?.[1]

  return {
    ...(color ? { color } : {}),
    ...(backgroundColor ? { backgroundColor } : {}),
    ...(bold ? { fontWeight: 700 as const } : {}),
    ...(italic ? { fontStyle: 'italic' as const } : {}),
  }
}

export function buildFormattedHtml(content: string, currentHtml: string | undefined, format: TextFormat) {
  const current = getTextAppearance(currentHtml)
  const bold = format.bold ?? current.fontWeight === 700
  const italic = format.italic ?? current.fontStyle === 'italic'
  const color = format.color !== undefined ? format.color : current.color
  const highlight = format.highlight !== undefined ? format.highlight : current.backgroundColor
  const styles = [
    color ? `color: ${color}` : '',
    highlight ? `background-color: ${highlight}` : '',
    bold ? 'font-weight: 700' : '',
    italic ? 'font-style: italic' : '',
  ].filter(Boolean).join('; ')

  return `<p${styles ? ` style="${styles}"` : ''}>${escapeText(content)}</p>`
}

const richTextBlockTags = new Set(['div', 'li', 'ol', 'p', 'ul'])

/**
 * Keeps only the inline formatting produced by the editor. Paste is handled as
 * plain text, but this second boundary also protects documents loaded from disk.
 */
export function sanitizeRichTextHtml(html: string) {
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['b', 'br', 'div', 'em', 'i', 'p', 'span', 'strong'],
    ALLOWED_ATTR: ['style'],
  })
  const template = document.createElement('template')
  template.innerHTML = clean

  template.content.querySelectorAll<HTMLElement>('[style]').forEach((element) => {
    const allowed = {
      color: element.style.color,
      backgroundColor: element.style.backgroundColor,
      fontStyle: element.style.fontStyle === 'italic' ? 'italic' : '',
      fontWeight: /^(?:bold|[6-9]00)$/i.test(element.style.fontWeight) ? '700' : '',
    }
    element.removeAttribute('style')
    if (allowed.color) element.style.color = allowed.color
    if (allowed.backgroundColor && allowed.backgroundColor !== 'transparent') {
      element.style.backgroundColor = allowed.backgroundColor
    }
    if (allowed.fontStyle) element.style.fontStyle = allowed.fontStyle
    if (allowed.fontWeight) element.style.fontWeight = allowed.fontWeight
    if (!element.getAttribute('style')) element.removeAttribute('style')
  })

  return template.innerHTML
}

export function richTextToPlainText(html: string) {
  const template = document.createElement('template')
  template.innerHTML = sanitizeRichTextHtml(html)

  const readNode = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? ''
    if (!(node instanceof Element)) return ''
    if (node.tagName.toLowerCase() === 'br') return '\n'
    const text = Array.from(node.childNodes).map(readNode).join('')
    return richTextBlockTags.has(node.tagName.toLowerCase()) ? `${text}\n` : text
  }

  return Array.from(template.content.childNodes)
    .map(readNode)
    .join('')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/\n+$/g, '')
}

export function plainTextToRichHtml(content: string) {
  return `<p>${escapeText(content)}</p>`
}

export function mergeRichTextHtml(parts: Array<{ content: string; html?: string }>) {
  if (!parts.some((part) => Boolean(part.html))) return undefined
  return parts
    .map((part) => sanitizeRichTextHtml(part.html ?? plainTextToRichHtml(part.content)))
    .join('<p><br></p>')
}
