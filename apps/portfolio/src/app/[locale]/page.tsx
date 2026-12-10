/* eslint-disable @next/next/no-img-element */
import CaseStudiesSection from "@/components/section/case-studies-section";
import ContactSection from "@/components/section/contact-section";
import ExperienceSection from "@/components/section/experience-section";
import ProjectsSection from "@/components/section/projects-section";
import ServicesSection from "@/components/section/services-section";
import { getPortfolio } from "@/content";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const data = getPortfolio(locale);

  return (
    <main className="relative flex min-h-dvh flex-col gap-12 sm:gap-16">
      <section id="hero" aria-labelledby="hero-title" className="grid grid-cols-[1fr_auto] items-start gap-x-5 gap-y-4 sm:gap-x-12 sm:gap-y-5">
        <div className="min-w-0 self-center space-y-2 sm:self-start sm:space-y-3">
          <p className="text-sm font-semibold text-[var(--dock-accent-strong)]">Backend Engineer</p>
          <h1 id="hero-title" className="text-4xl font-semibold tracking-tight sm:text-5xl">{data.name}</h1>
        </div>
        <img
          src={data.avatarUrl}
          alt={data.name}
          width={240}
          height={240}
          className="col-start-2 row-start-1 size-24 self-start rounded-2xl border object-cover sm:row-span-3 sm:self-center sm:size-52 lg:size-60"
        />
        <p className="col-span-2 max-w-xl text-sm leading-relaxed text-muted-foreground sm:col-span-1 sm:col-start-1 sm:row-start-2 sm:text-base">{data.summary}</p>
        <div className="col-span-2 sm:col-span-1 sm:col-start-1 sm:row-start-3">
          <ExperienceSection experience={data.experience} title={data.labels.experience} />
        </div>
      </section>

      <ServicesSection services={data.services} labels={data.labels} />

      <CaseStudiesSection writing={data.writing} labels={data.labels} />

      <ProjectsSection items={data.projects} title={data.labels.projects} description={data.labels.projectsDescription} />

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
