import { Mascot } from './Mascot' // KENZ-ASSISTANT
import { Assistant } from './Assistant' // KENZ-ASSISTANT
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { initI18n } from './i18n'

initI18n()
createRoot(document.getElementById('root')!).render(<><App /><Mascot /><Assistant /></>)
