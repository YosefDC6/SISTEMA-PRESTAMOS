import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import './styles/global.css'
import './styles/improvements.css'
import './styles/dark.css'
import '@fontsource-variable/figtree'
import '@fontsource-variable/unbounded'
import './styles/theme.css'
import { initTheme } from './utils/theme'

// Aplica el tema antes de dibujar para que no parpadee
initTheme()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
