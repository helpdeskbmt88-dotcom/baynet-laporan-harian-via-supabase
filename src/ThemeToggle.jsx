import { Moon, Sun } from 'lucide-react'

export function initialTheme() {
  try {
    const saved = localStorage.getItem('baynet-theme')
    if (saved === 'dark' || saved === 'light') return saved
  } catch { /* Use the device preference if storage is unavailable. */ }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

export default function ThemeToggle({ theme, onToggle }) {
  const dark = theme === 'dark'
  const Icon = dark ? Sun : Moon
  return <button type="button" className="theme-toggle" aria-label="Mode malam" aria-pressed={dark}
    title={dark ? 'Aktifkan mode terang' : 'Aktifkan mode malam'} onClick={onToggle}>
    <Icon size={18} aria-hidden="true"/>
  </button>
}
