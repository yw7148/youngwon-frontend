import type { PortfolioData } from "@/content/schema";
import { formatServiceDestination } from "@/lib/home-links";
import { ArrowUpRight, MapIcon } from "lucide-react";

type Props = Pick<PortfolioData, "services" | "serverMapSimulations" | "labels" | "url">;

export default function ServicesSection({
  services,
  serverMapSimulations,
  labels,
  url,
}: Props) {
  return (
    <section id="services" aria-labelledby="services-title" className="scroll-mt-24 space-y-5">
      <div className="space-y-1.5">
        <h2 id="services-title" className="text-2xl font-semibold sm:text-3xl">{labels.services}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">{labels.servicesDescription}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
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
              <span className="text-xs text-muted-foreground">{formatServiceDestination(service.href, url)}</span>
              <span className="text-sm font-semibold text-[var(--dock-accent-strong)] group-hover:underline group-focus-visible:underline">
                {service.ctaLabel ?? labels.visitService}
              </span>
            </div>
          </a>
        ))}
      </div>
      <div
        aria-labelledby="server-map-simulations-title"
        className="rounded-2xl border border-dashed border-[var(--dock-border)] bg-muted/35 p-4 sm:px-5 sm:py-4"
      >
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <MapIcon className="size-4 shrink-0 text-[var(--dock-accent-strong)]" aria-hidden="true" />
          <h3 id="server-map-simulations-title" className="text-sm font-semibold text-foreground">
            {labels.serverMapSimulationsTitle}
          </h3>
          <span className="rounded-full border border-[var(--dock-border)] bg-background/80 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
            {labels.serverMapSimulationsBadge}
          </span>
        </div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground sm:text-sm">
          {labels.serverMapSimulationsDescription}
        </p>
        <ul className="mt-3 grid gap-2.5 sm:grid-cols-2">
          {serverMapSimulations.map((simulation) => (
            <li key={simulation.id} className="min-w-0">
              <a
                href={simulation.href}
                className="group flex h-full min-w-0 items-center justify-between gap-3 rounded-xl border border-[var(--dock-border)] bg-card/90 px-3.5 py-2.5 transition-colors hover:border-[var(--dock-accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dock-accent)]"
              >
                <div className="min-w-0 space-y-0.5">
                  <span className="block text-sm font-semibold text-foreground">{simulation.title}</span>
                  <span className="block text-xs leading-relaxed text-muted-foreground">{simulation.description}</span>
                </div>
                <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-[var(--dock-accent-strong)] group-hover:underline group-focus-visible:underline">
                  {labels.openSimulation}
                  <ArrowUpRight className="size-3.5 shrink-0" aria-hidden="true" />
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
