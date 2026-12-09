import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { Summary } from './Summary'
import './style.css'

const Workroom = lazy(() => import('./Workroom'))
const isWorkroom = ['/workspace', '/auth/callback'].includes(window.location.pathname)
const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

createRoot(root).render(
  <StrictMode>
    <header>
      <strong>Devhub</strong>
      <nav aria-label="Devhub">
        <a href="/" aria-current={isWorkroom ? undefined : 'page'}>작업 현황</a>
        <a href="/workspace" aria-current={isWorkroom ? 'page' : undefined}>작업실</a>
        <a href="https://youngwon.me/ko">포트폴리오</a>
        <a href="https://blog.youngwon.me/">블로그</a>
      </nav>
    </header>
    {isWorkroom ? <Suspense fallback={<p role="status">불러오는 중…</p>}><Workroom /></Suspense> : <Summary />}
  </StrictMode>,
)
