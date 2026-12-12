import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/nunito'
import './styles.css'
import App from './App'

// Remember the last clicks so a hang report can say what led to it.
document.addEventListener(
  'click',
  (e) => {
    const el = (e.target as Element | null)?.closest('button, a, input, select, [role], [title]')
    if (!el) return
    const label = (el.getAttribute('title') || el.textContent || el.getAttribute('placeholder') || '').trim().replace(/\s+/g, ' ')
    window.api.breadcrumb(`${el.tagName.toLowerCase()} ${label.slice(0, 60)}`)
  },
  true
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
