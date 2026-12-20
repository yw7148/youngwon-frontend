import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isLocale, routing } from "@/i18n/routing";
import { PortfolioShell } from "@/components/portfolio-shell";
import { HiroWorkspace } from "./workspace";

type Props = { params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const title = locale === "ko" ? "HIRO · 이력서 검토와 면접 준비" : "HIRO · Résumé review and interview preparation";
  const description = locale === "ko"
    ? "브라우저에서 이력서 PDF를 열거나 텍스트를 붙여넣고 면접을 준비하세요. 채용 요건과 대조할 수도 있어요."
    : "Open a résumé PDF or paste text to prepare for interviews in your browser. Optionally compare it with a job description.";

  return {
    title,
    description,
    alternates: { canonical: `/${locale}/hiro`, languages: { ko: "/ko/hiro", en: "/en/hiro" } },
    openGraph: { title, description, url: `/${locale}/hiro`, locale: locale === "ko" ? "ko_KR" : "en_US", type: "website" },
  };
}

export default async function HiroPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return <PortfolioShell locale={locale} current="hiro" mainId="hiro-workspace"><HiroWorkspace language={locale} /></PortfolioShell>;
}
