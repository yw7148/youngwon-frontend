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
  return <SiteDock site="portfolio" locale={locale} workshop={workshop} current={current} />;
}
