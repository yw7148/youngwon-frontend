import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PortfolioShell } from "@/components/portfolio-shell";
import CaseStudiesSection from "@/components/section/case-studies-section";
import ContactSection from "@/components/section/contact-section";
import ExperienceSection from "@/components/section/experience-section";
import ServicesSection from "@/components/section/services-section";
import { getPortfolio } from "@/content";
import { isLocale } from "@/i18n/routing";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const data = getPortfolio(locale);
  const title = locale === "ko" ? "소개" : "About";
  return {
    title,
    description: data.description,
    openGraph: { title, description: data.description, url: `/${locale}/about`, locale: locale === "ko" ? "ko_KR" : "en_US" },
    alternates: { canonical: `/${locale}/about`, languages: { ko: "/ko/about", en: "/en/about" } },
  };
}

export default async function AboutPage({ params }: Props) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const data = getPortfolio(locale);

  return <PortfolioShell locale={locale} current="about">
    <main className="document-page" id="main-content" tabIndex={-1}>
      <header>
        <h1>{locale === "ko" ? "김영원 소개" : "About Youngwon Kim"}</h1>
        {data.summary.map(line => <p key={line}>{line}</p>)}
      </header>
      <div className="about-content">
        <ExperienceSection experience={data.experience} title={data.labels.experience} />
        <ServicesSection
          services={data.services}
          serverMapSimulations={data.serverMapSimulations}
          labels={data.labels}
          url={data.url}
        />
        <CaseStudiesSection writing={data.writing} labels={data.labels} />
        <section id="skills" aria-labelledby="skills-title" className="space-y-4 scroll-mt-24">
          <h2 id="skills-title" className="section-heading">{data.labels.skills}</h2>
          <ul className="flex flex-wrap gap-2">
            {data.skills.map(skill => <li key={skill.name} className="rounded-full border bg-muted px-3 py-1.5 text-sm">{skill.name}</li>)}
          </ul>
        </section>
        <section id="contact" className="scroll-mt-24">
          <ContactSection title={data.labels.contactTitle} description={data.labels.contactDescription} email={data.contact.email} />
        </section>
      </div>
    </main>
  </PortfolioShell>;
}
