import type { PortfolioData } from "@/content/schema";

type Props = Pick<PortfolioData, "experience"> & {
  title: string;
};

export default function ExperienceSection({ experience, title }: Props) {
  return (
    <section id="experience" aria-labelledby="experience-title" className="scroll-mt-24 space-y-3">
      <h2 id="experience-title" className="text-base font-semibold">{title}</h2>
      <ol className="ml-1 space-y-3 border-l pl-4 lg:space-y-4">
        {experience.map((item, index) => (
          <li key={item.company} className="relative">
            <span
              aria-hidden="true"
              className={`absolute top-1.5 -left-[22px] size-2.5 rounded-full border-2 border-background lg:top-2 ${index === 0 ? "bg-[var(--dock-accent)]" : "bg-muted-foreground/60"}`}
            />
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h3 className="text-sm font-semibold lg:text-base">{item.company}</h3>
              <p className="text-xs tabular-nums text-muted-foreground lg:text-sm">{item.period}</p>
            </div>
            <p className="mt-0.5 text-sm leading-relaxed lg:text-base/6">{item.role}</p>
            <p className="text-sm leading-relaxed text-muted-foreground lg:text-base/6">{item.focus}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
