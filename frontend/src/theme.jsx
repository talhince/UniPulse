import { useState } from 'react'

export function ThemeToggle() {
  const [theme, setTheme] = useState(() =>
    document.documentElement.classList.contains('dark') ? 'DARK' : 'LIGHT',
  )

  const toggle = () => {
    const next = theme === 'DARK' ? 'LIGHT' : 'DARK'
    document.documentElement.classList.toggle('dark', next === 'DARK')
    localStorage.setItem('unipulse.theme', next)
    setTheme(next)
  }

  const label = theme === 'DARK' ? 'Açık temaya geç' : 'Koyu temaya geç'
  return (
    <button type="button" className="btn-secondary !px-3" onClick={toggle} aria-label={label} title={label}>
      {theme === 'DARK' ? '☀️' : '🌙'}
    </button>
  )
}
