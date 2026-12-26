import { useEffect, useState } from 'react'

import type { AppPreferences } from '../types'

function resolveIsDark(theme: AppPreferences['theme']): boolean {
  if (theme === 'dark') return true
  if (theme === 'light') return false
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches)
}

export function useThemePreference(
  theme: AppPreferences['theme'],
  previewTheme: AppPreferences['theme'] | null,
) {
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches),
  )

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const applyTheme = () => {
      const selectedTheme = previewTheme ?? theme
      const resolved = selectedTheme === 'system' ? (media.matches ? 'dark' : 'light') : selectedTheme
      document.documentElement.dataset.theme = resolved
      document.documentElement.dataset.themePreference = selectedTheme
    }
    const onChange = (event: MediaQueryListEvent) => {
      setSystemDark(event.matches)
      applyTheme()
    }
    applyTheme()
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [theme, previewTheme])

  const activeTheme = previewTheme ?? theme
  const isDark = activeTheme === 'system' ? systemDark : resolveIsDark(activeTheme)

  return { isDark }
}
