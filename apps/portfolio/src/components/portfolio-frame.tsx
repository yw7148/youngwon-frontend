"use client";

import { useEffect, type ReactNode } from "react";
import type { Locale } from "@/i18n/routing";
import Navbar from "./navbar";

export function PortfolioFrame({
  locale,
  workshop,
  current,
  mainId = "main-content",
  children,
}: {
  locale: Locale;
  workshop: string;
  current?: "home" | "about" | "hiro" | "account" | "admin";
  mainId?: string;
  children: ReactNode;
}) {
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return <div className="portfolio-shell" lang={locale}>
    <a className="skip-link" href={`#${mainId}`}>{locale === "ko" ? "본문으로 이동" : "Skip to content"}</a>
    <Navbar locale={locale} current={current} workshop={workshop} />
    {children}
  </div>;
}
