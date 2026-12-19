"use client";

import { useEffect } from "react";
import type { Locale } from "@/i18n/routing";

export function HomeAnchors({ locale, articleIds }: { locale: Locale; articleIds: string[] }) {
  useEffect(() => {
    const aboutAnchors = new Set(["experience", "projects", "writing", "skills", ...articleIds]);
    const follow = () => {
      if (aboutAnchors.has(window.location.hash.slice(1))) {
        window.location.replace(`/${locale}/about${window.location.hash}`);
      }
    };
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [locale, articleIds]);
  return null;
}
