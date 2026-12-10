import { lazy, StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { Home } from './Home'
import './style.css'

const AdminGate = lazy(() => import('./AdminGate').then(module => ({ default: module.AdminGate })))
const isAdmin = ['/workspace', '/auth/callback', '/admin'].includes(window.location.pathname.replace(/\/$/, ''))
const root = document.getElementById('root')
if (!root) throw new Error('Missing application root')

createRoot(root).render(
  <StrictMode>
    <a className="skip-link" href="#main">본문 바로가기</a>
    <header className="site-header">
      <a className="brand" href="/"><span className="brand-mark" aria-hidden="true">D<span>.</span></span> DevHub</a>
      <nav aria-label="서비스 탐색">
        <a href="/" aria-current={!isAdmin ? 'page' : undefined}>홈</a>
        <a href="https://youngwon.me/ko">포트폴리오 <span aria-hidden="true">↗</span></a>
        <a href="https://blog.youngwon.me/">블로그 <span aria-hidden="true">↗</span></a>
        <a className="admin-link" href="/admin" aria-current={isAdmin ? 'page' : undefined}>관리자</a>
      </nav>
    </header>
    {isAdmin ? <Suspense fallback={<main id="main"><p role="status">인증 확인 중…</p></main>}><AdminGate /></Suspense> : <Home />}
    <footer className="site-footer"><span>DevHub · Youngwon</span><span>{isAdmin ? '관리자 전용 공간' : '공개된 개발 기록을 바탕으로 작성합니다.'}</span></footer>
  </StrictMode>,
)
