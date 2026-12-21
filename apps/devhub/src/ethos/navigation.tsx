import { createRoot } from 'react-dom/client'
import { PublicDock } from '../PublicDock'

const host = document.getElementById('ethos-navigation')
if (host) createRoot(host).render(<PublicDock />)
