import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { lookNow, loadLook } from './looks/looks'

const draw = () => createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

// The shop's look (src/looks/looks.js): V1 is drawn at once, as always; another look first loads its own parts.
const loading = loadLook(lookNow())
if (loading) loading.then(draw)
else draw()
