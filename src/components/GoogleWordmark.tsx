const GOOGLE_LETTERS = [
  ['G', '#4285F4'],
  ['o', '#EA4335'],
  ['o', '#FBBC05'],
  ['g', '#4285F4'],
  ['l', '#34A853'],
  ['e', '#EA4335'],
] as const

export function GoogleWordmark() {
  return (
    <span className="google-wordmark" aria-label="Google">
      {GOOGLE_LETTERS.map(([letter, color], index) => (
        <span
          aria-hidden="true"
          className="google-wordmark-letter"
          key={`${letter}-${index}`}
          style={{ color }}
        >
          {letter}
        </span>
      ))}
    </span>
  )
}
