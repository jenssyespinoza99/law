import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { applyTheme, watchSystemTheme } from './theme'

applyTheme()
watchSystemTheme()

createRoot(document.getElementById('root')!).render(<App />)
