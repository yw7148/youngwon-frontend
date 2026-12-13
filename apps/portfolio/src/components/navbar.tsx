"use client";

import { ModeToggle } from "@/components/mode-toggle";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import {
  BookOpenIcon,
  GithubIcon,
  TerminalIcon,
  HomeIcon,
  LanguagesIcon,
  UserRoundIcon,
} from "lucide-react";
import { useLocale } from "next-intl";

const BLOG_URL = "https://blog.youngwon.me";
const GITHUB_URL = "https://github.com/yw7148";

export default function Navbar({ showAccount, devhubUrl }: { showAccount: boolean; devhubUrl?: string }) {
  const locale = useLocale();
  const pathname = usePathname();
  const router = useRouter();
  const nextLocale = locale === "ko" ? "en" : "ko";
  const labels =
    locale === "ko"
      ? {
          navigation: "사이트 메뉴",
          portfolio: "포트폴리오",
          blog: "블로그",
          devhub: "DevHub",
          github: "GitHub (새 창)",
          locale: "English",
          theme: "테마 전환",
          account: "내 계정",
        }
      : {
          navigation: "Site navigation",
          portfolio: "Portfolio",
          blog: "Blog",
          devhub: "DevHub",
          github: "GitHub (new tab)",
          locale: "Korean",
          theme: "Toggle theme",
          account: "Your account",
        };

  return (
    <header className="site-header">
      <nav className="site-dock" aria-label={labels.navigation}>
        <Link
          className="dock-item"
          href="/"
          aria-label={labels.portfolio}
          aria-current={pathname === "/" ? "page" : undefined}
          data-tooltip="Portfolio"
        >
          <HomeIcon aria-hidden="true" />
        </Link>
        <a
          className="dock-item"
          href={BLOG_URL}
          aria-label={labels.blog}
          data-tooltip="Blog"
        >
          <BookOpenIcon aria-hidden="true" />
        </a>
        {devhubUrl ? (
          <a className="dock-item" href={devhubUrl} aria-label={labels.devhub} data-tooltip="DevHub">
            <TerminalIcon aria-hidden="true" />
          </a>
        ) : null}

        <span className="dock-separator" aria-hidden="true" />

        <a
          className="dock-item"
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={labels.github}
          data-tooltip="GitHub"
        >
          <GithubIcon aria-hidden="true" />
        </a>

        <span className="dock-separator" aria-hidden="true" />

        <button
          type="button"
          className="dock-item"
          aria-label={labels.locale}
          data-tooltip={labels.locale}
          onClick={() => router.replace(pathname, { locale: nextLocale })}
        >
          <LanguagesIcon aria-hidden="true" />
        </button>
        <ModeToggle
          className="dock-item"
          aria-label={labels.theme}
          data-tooltip="Theme"
        />
        {showAccount ? (
          // OIDC recovery must run as a document navigation, including its redirects.
          // eslint-disable-next-line @next/next/no-html-link-for-pages
          <a className="dock-item" href="/account" aria-label={labels.account} data-tooltip={labels.account}>
            <UserRoundIcon aria-hidden="true" />
          </a>
        ) : null}
      </nav>
    </header>
  );
}
