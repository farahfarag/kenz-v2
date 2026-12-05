import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initRipple, initTilt, initReveal } from './fx'
import { initDiag } from './diag'
import { initI18n } from './i18n'
import { LangToggle } from './LangToggle'
import { Mascot } from './Mascot'
initRipple(); initTilt(); initReveal(); initDiag()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
    <div className="lang-fixed" data-i18n-skip><LangToggle /></div>
    <Mascot />
  </StrictMode>,
)
initI18n()
