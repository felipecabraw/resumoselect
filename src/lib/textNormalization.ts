const listMarker = /^(?:[-*•▪◦–—]|\d{1,3}[.)]|[A-Za-z][.)])\s+/u

function normalizeLine(line: string) {
  return line
    .replace(/\u00ad/g, '')
    .replace(/[\t\u00a0 ]+/g, ' ')
    .trim()
}

function joinWrappedLines(lines: string[]) {
  let result = ''

  for (const line of lines.map(normalizeLine).filter(Boolean)) {
    if (!result) {
      result = line
      continue
    }

    if (listMarker.test(line)) {
      result += `\n${line}`
      continue
    }

    // Remove hifenização criada exclusivamente pela quebra de linha (ex.: "jurí-\ndico").
    if (/\p{L}-$/u.test(result) && /^\p{Ll}/u.test(line)) {
      result = `${result.slice(0, -1)}${line}`
      continue
    }

    result += ` ${line}`
  }

  return result
}

/**
 * Removes hard wrapping commonly introduced by PDF readers, OCR and web pages.
 * Blank lines remain paragraph boundaries and explicit list markers remain items.
 */
export function normalizeTextFlow(value: string) {
  const normalized = value
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .trim()

  if (!normalized) return ''

  return normalized
    .split(/\n\s*\n+/u)
    .map((paragraph) => joinWrappedLines(paragraph.split('\n')))
    .filter(Boolean)
    .join('\n\n')
}
