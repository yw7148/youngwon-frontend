import CaseStudiesSection from "@/components/section/case-studies-section";
import ContactSection from "@/components/section/contact-section";
import ExperienceSection from "@/components/section/experience-section";
import ServicesSection from "@/components/section/services-section";
import { getPortfolio } from "@/content";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const data = getPortfolio(locale);

  return (
    <main className="relative flex min-h-dvh flex-col gap-12 sm:gap-16 lg:pt-14">
      <section id="hero" aria-labelledby="hero-title" className="grid items-start gap-y-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-x-14">
        <div className="relative">
          <p className="text-sm font-semibold text-[var(--dock-accent-strong)] sm:text-base">Backend Engineer</p>
          <h1 id="hero-title" className="mt-2 text-4xl font-semibold tracking-tight sm:mt-3 sm:text-5xl lg:text-6xl">{data.name}</h1>
          <div className="mt-5 space-y-1 text-base leading-relaxed text-balance text-muted-foreground sm:mt-6 sm:text-lg">
            {data.summary.map((line) => <p key={line}>{line}</p>)}
          </div>
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute -top-1 right-0 h-7 w-20 text-orange-700/25 sm:h-10 sm:w-28 lg:static lg:mt-8 lg:mr-5 lg:ml-auto lg:h-14 lg:w-40 dark:text-orange-300/30"
            viewBox="0 0 160 56"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M4 51C39 49 84 37 116 23" vectorEffect="non-scaling-stroke" opacity=".4" />
            <path d="m114 20 41-15-16 26-8-7-6 9 1-11-12-2Zm12 2 29-17-24 19m-6 9 8-7" vectorEffect="non-scaling-stroke" />
          </svg>
        </div>
        <ExperienceSection experience={data.experience} title={data.labels.experience} />
      </section>

      <ServicesSection
        services={data.services}
        serverMapSimulations={data.serverMapSimulations}
        labels={data.labels}
        url={data.url}
      />

      <CaseStudiesSection writing={data.writing} labels={data.labels} />

      <section id="skills" aria-labelledby="skills-title" className="space-y-4 scroll-mt-24">
        <h2 id="skills-title" className="text-2xl font-semibold">{data.labels.skills}</h2>
        <ul className="flex flex-wrap gap-2">
          {data.skills.map((skill) => <li key={skill.name} className="rounded-md border px-3 py-2 text-sm">{skill.name}</li>)}
        </ul>
      </section>

      <section id="contact" className="scroll-mt-24">
        <ContactSection label={data.labels.contact} title={data.labels.contactTitle} description={data.labels.contactDescription} email={data.contact.email} />
      </section>
    </main>
  );
}
