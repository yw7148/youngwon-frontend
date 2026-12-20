import type { PortfolioData } from "@/content/schema";
import { ArrowUpRight } from "lucide-react";
import { siteLinks } from "../../../../../packages/site-dock/links";

type Props = Pick<PortfolioData, "writing" | "labels">;

export default function CaseStudiesSection({ writing, labels }: Props) {
  return (
    <section id="projects" aria-labelledby="writing-title" className="scroll-mt-24">
      <div id="writing" className="scroll-mt-24 space-y-5">
        <div className="space-y-1.5">
          <h2 id="writing-title" className="section-heading">{labels.writing}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">{labels.writingDescription}</p>
        </div>
        <div className="divide-y border-y">
          {writing.map((post) => (
            <article key={post.id} id={post.id} className="scroll-mt-24">
              <a
                href={post.href}
                hrefLang="ko"
                className="group flex items-start justify-between gap-4 rounded-sm py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:items-center"
              >
                <div className="min-w-0 space-y-1.5">
                  <h3 className="font-semibold leading-snug underline-offset-4 group-hover:underline group-focus-visible:underline">{post.label}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">{post.description}</p>
                </div>
                <span className="flex shrink-0 items-center gap-1.5 text-sm font-medium text-muted-foreground">
                  <span className="sr-only sm:not-sr-only">{labels.readArticle}</span>
                  <ArrowUpRight className="size-4 shrink-0" aria-hidden="true" />
                </span>
              </a>
            </article>
          ))}
        </div>
        <a
          href={siteLinks.blog}
          className="inline-flex items-center gap-2 rounded-sm text-sm font-medium underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {labels.blog}<ArrowUpRight className="size-4" aria-hidden="true" />
        </a>
      </div>
    </section>
  );
}
