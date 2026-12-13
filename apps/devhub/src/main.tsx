import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { Home } from './Home'
import { PublicDock } from './PublicDock'
import './style.css'
import './public.css'

const AdminGate = lazy(() => import('./AdminGate').then(module => ({ default: module.AdminGate })))
const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')
const isAdmin = root.hasAttribute('data-admin')

if (window.self !== window.top && isAdmin) {
  void import('./oidc').then(({ finishFramedLogin }) => finishFramedLogin())
} else createRoot(root).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="light" enableColorScheme={false}>
      <div className={`public-shell${isAdmin ? ' admin-shell' : ''}`}>
        <a className="skip-link" href="#main">본문 바로가기</a>
        <PublicDock admin={isAdmin} />
        {isAdmin ? (
          <Suspense fallback={<main id="main" className="home"><p role="status">인증 확인 중…</p></main>}><AdminGate /></Suspense>
        ) : <Home />}
        <footer className="desk-footer">
          <span>DevHub · Youngwon</span>
          <span>{isAdmin ? '관리자 전용 공간' : '선별한 공개 작업 메모와 직접 게시한 메모입니다.'}</span>
        </footer>
      </div>
    </ThemeProvider>
  </StrictMode>,
)
