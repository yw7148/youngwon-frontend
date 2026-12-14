import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { Home } from './Home'
import { PublicDock } from './PublicDock'
import './style.css'
import './public.css'

const AdminGate = lazy(() => import('./AdminGate').then(module => ({ default: module.AdminGate })))
const ServerMap = lazy(() => import('./server-map/ServerMap').then(module => ({ default: module.ServerMap })))
const Serendipity = lazy(() => import('./serendipity/Serendipity').then(module => ({ default: module.Serendipity })))
const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')
const isAdmin = root.hasAttribute('data-admin')
const isServerMap = root.hasAttribute('data-server-map')
const isSerendipity = /^\/lab\/serendipity\/?$/.test(window.location.pathname)

if (window.self !== window.top && isAdmin) {
  void import('./oidc').then(({ finishFramedLogin }) => finishFramedLogin())
} else createRoot(root).render(
  <StrictMode>
    <ThemeProvider attribute="class" defaultTheme="light" enableColorScheme={false}>
      <div className={`public-shell${isAdmin ? ' admin-shell' : isServerMap ? ' map-shell' : ''}`}>
        <a className="skip-link" href="#main">본문 바로가기</a>
        <PublicDock admin={isAdmin} home={!isServerMap && !isSerendipity && !isAdmin} />
        {isAdmin ? (
          <Suspense fallback={<main id="main" className="home"><p role="status">인증 확인 중…</p></main>}><AdminGate /></Suspense>
        ) : isServerMap ? (
          <Suspense fallback={<main id="main" className="home" tabIndex={-1}><p role="status">서버 지도 불러오는 중…</p></main>}><ServerMap /></Suspense>
        ) : isSerendipity ? (
          <Suspense fallback={<main id="main" className="home" tabIndex={-1}><p role="status">실험실을 여는 중…</p></main>}><Serendipity /></Suspense>
        ) : <Home />}
        <footer className="desk-footer">
          <span>DevHub · Youngwon</span>
          {isAdmin && <span>관리자 전용 공간</span>}
          {isSerendipity && <span>공개 실험실</span>}
          {!isAdmin && !isServerMap && !isSerendipity && <span>선별한 공개 작업 메모와 직접 게시한 메모입니다.</span>}
        </footer>
      </div>
    </ThemeProvider>
  </StrictMode>,
)
