import { Mascot } from './Mascot' // KENZ-ASSISTANT
import { Assistant } from './Assistant' // KENZ-ASSISTANT
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import './kenz-skin.css' // KENZ-SKIN: the approved midnight design, loaded last so it wins
import { initI18n, useLang } from './i18n'
import { BASE } from './api'

initI18n()
// KZ-ROOT-LANG: the whole tree re-renders when the language changes. Without this a screen that
// draws its own text with t() keeps the old language until something else makes it redraw.
function Root() {
  useLang()
  return <><App /><Mascot /><Assistant /></>
}
createRoot(document.getElementById('root')!).render(<Root />)

// KENZ-FAST: while the visitor is still reading the first screen, wake the server (its first answer
// after an idle spell takes seconds; every answer after that is fast) and fetch the market screen,
// which is one tap away, in the background.
const idle = (fn: () => void) => { const w = (window as any).requestIdleCallback; if (w) w(fn, { timeout: 3000 }); else window.setTimeout(fn, 1500) }
idle(() => { fetch(BASE + '/health').catch(() => {}); void import('./market') })
// KENZ-PUSH: the service worker is registered quietly; without it a notification cannot arrive
idle(() => { void import('./push').then((m) => m.registerSW()) })

import { startI18nPass } from './kz-i18n'
startI18nPass()
