import { SiteDock } from "../../../../packages/site-dock/SiteDock";
import type { Locale } from "@/i18n/routing";

export default function Navbar({
  locale,
  current,
  workshop,
}: {
  locale: Locale;
  workshop: string;
  current?: "home" | "about" | "hiro" | "account" | "admin";
}) {
  const other = locale === "ko" ? "en" : "ko";
  const subpath = current === "about" || current === "hiro" ? `/${current}` : "";
  return <SiteDock
    locale={locale}
    home={`/${locale}`}
    about={`/${locale}/about`}
    workshop={workshop}
    hiro={`/${locale}/hiro`}
    account="/account"
    current={current}
    language={{ locale: other, label: other === "en" ? "English" : "한국어", href: `/${other}${subpath}` }}
  />;
}
