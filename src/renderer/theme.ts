export type Theme = 'dark' | 'light' | 'system'

const media = () => window.matchMedia('(prefers-color-scheme: light)')

export function getTheme(): Theme {
  return (localStorage.getItem('law.theme') as Theme) || 'dark'
}

export function applyTheme(t: Theme = getTheme()) {
  const light = t === 'light' || (t === 'system' && media().matches)
  document.documentElement.classList.toggle('light', light)
  document.documentElement.classList.toggle('dark', !light)
  window.law?.setTheme?.(light ? 'light' : 'dark')
}

export function setTheme(t: Theme) {
  localStorage.setItem('law.theme', t)
  applyTheme(t)
}

export function watchSystemTheme() {
  media().addEventListener('change', () => getTheme() === 'system' && applyTheme())
}
