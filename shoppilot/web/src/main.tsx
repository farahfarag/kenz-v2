import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { initRipple, initTilt, initReveal } from './fx'
import { initDiag } from './diag'
initRipple(); initTilt(); initReveal(); initDiag()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
