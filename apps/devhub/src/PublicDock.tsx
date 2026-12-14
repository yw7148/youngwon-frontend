import { BookOpenIcon, GithubIcon, HomeIcon, MoonIcon, SunIcon, TerminalIcon, UserRoundIcon } from 'lucide-react'
import { useTheme } from 'next-themes'

export function PublicDock({ admin, home }: { admin: boolean; home: boolean }) {
  const { resolvedTheme, setTheme } = useTheme()

  return (
    <header className="site-header">
      <nav className="site-dock" aria-label="사이트 메뉴">
        <a className="dock-item" href="https://youngwon.me/ko" aria-label="포트폴리오" data-tooltip="Portfolio">
          <HomeIcon aria-hidden="true" />
        </a>
        <a className="dock-item" href="https://blog.youngwon.me/" aria-label="블로그" data-tooltip="Blog">
          <BookOpenIcon aria-hidden="true" />
        </a>
        <a className="dock-item" href="/" aria-label="DevHub" aria-current={home ? "page" : undefined} data-tooltip="DevHub">
          <TerminalIcon aria-hidden="true" />
        </a>
        <span className="dock-separator" aria-hidden="true" />
        <a className="dock-item" href="https://github.com/yw7148" target="_blank" rel="noopener noreferrer" aria-label="GitHub (새 창)" data-tooltip="GitHub">
          <GithubIcon aria-hidden="true" />
        </a>
        <span className="dock-separator" aria-hidden="true" />
        <button className="dock-item" type="button" aria-label="테마 전환" data-tooltip="Theme" onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          <SunIcon className="theme-icon-sun" aria-hidden="true" />
          <MoonIcon className="theme-icon-moon" aria-hidden="true" />
        </button>
        <a className="dock-item" href="/admin" aria-label="관리자" aria-current={admin ? "page" : undefined} data-tooltip="Admin">
          <UserRoundIcon aria-hidden="true" />
        </a>
      </nav>
    </header>
  )
}
