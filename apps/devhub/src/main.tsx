import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { ThemeProvider } from 'next-themes'
import { Home } from './Home'
import { promisePath } from './promise-model'
import { PublicDock } from './PublicDock'
import './style.css'
import './public.css'

const AdminGate = lazy(() => import('./AdminGate').then(module => ({ default: module.AdminGate })))
const UserPromise = lazy(() => import('./UserPromise').then(module => ({ default: module.UserPromise })))
const path = window.location.pathname.replace(/\/$/, '')
const isAdmin = ['/workspace', '/auth/callback', '/admin'].includes(path)
const isPromise = path === promisePath
const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

createRoot(root).render(
  <StrictMode>
    {isAdmin ? (
      <>
        <a className="skip-link" href="#main">본문 바로가기</a>
        <header className="admin-header">
          <a className="brand" href="/"><span className="brand-mark" aria-hidden="true">D<span>.</span></span> DevHub</a>
          <nav aria-label="서비스 탐색">
            <a href="/">홈</a>
            <a href="https://youngwon.me/ko">포트폴리오 <span aria-hidden="true">↗</span></a>
            <a href="https://blog.youngwon.me/">블로그 <span aria-hidden="true">↗</span></a>
            <a className="admin-link" href="/admin" aria-current="page">관리자</a>
          </nav>
        </header>
        <Suspense fallback={<main id="main"><p role="status">인증 확인 중…</p></main>}><AdminGate /></Suspense>
        <footer className="site-footer"><span>DevHub · Youngwon</span><span>관리자 전용 공간</span></footer>
      </>
    ) : (
      <ThemeProvider attribute="class" defaultTheme="light" enableColorScheme={false}>
        <div className="public-shell">
          <a className="skip-link" href="#main">본문 바로가기</a>
          <PublicDock />
          {isPromise
            ? <Suspense fallback={<main id="main"><p role="status">서비스 열기…</p></main>}><UserPromise /></Suspense>
            : <Home />}
          <footer className="desk-footer">
            <span>DevHub · Youngwon</span>
            <span>{isPromise ? 'AI 제품 가설 발견 · 공개 서비스' : '공개된 글과 변경 기록에서 고른 메모입니다.'}</span>
          </footer>
        </div>
      </ThemeProvider>
    )}
  </StrictMode>,
)
