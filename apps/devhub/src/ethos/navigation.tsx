import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { PublicDock } from '../PublicDock'

const host = document.getElementById('ethos-navigation')
if (host) createRoot(host).render(<ThemeProvider attribute="class" defaultTheme="light">
  <PublicDock />
</ThemeProvider>)
