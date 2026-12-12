import type { PortfolioData } from "@/content/schema";
import { ArrowUpRight } from "lucide-react";

type Props = Pick<PortfolioData, "services" | "labels">;

export default function ServicesSection({ services, labels }: Props) {
  return (
    <section id="services" aria-labelledby="services-title" className="scroll-mt-24 space-y-5">
      <div className="space-y-1.5">
        <h2 id="services-title" className="text-2xl font-semibold sm:text-3xl">{labels.services}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">{labels.servicesDescription}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {services.map((service) => (
          <a
            key={service.href}
            href={service.href}
            className="group flex min-w-0 flex-col gap-5 rounded-2xl border border-[var(--dock-border)] bg-card p-5 transition-colors hover:border-[var(--dock-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dock-accent)] sm:p-6"
          >
            <div className="flex items-center justify-between">
              <span aria-hidden="true" className="grid size-11 place-items-center rounded-xl bg-[var(--dock-accent-soft)] text-[var(--dock-accent-strong)]">
                <service.icon className="size-5" />
              </span>
              <ArrowUpRight className="size-5 text-muted-foreground group-hover:text-[var(--dock-accent-strong)]" aria-hidden="true" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-2xl font-semibold">{service.title}</h3>
              <p className="text-sm leading-relaxed text-muted-foreground">{service.description}</p>
            </div>
            <div className="mt-auto flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 border-t pt-4">
              <span className="text-xs text-muted-foreground">{new URL(service.href).hostname}</span>
              <span className="text-sm font-semibold text-[var(--dock-accent-strong)] group-hover:underline group-focus-visible:underline">{labels.visitService}</span>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
