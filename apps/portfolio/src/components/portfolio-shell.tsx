import type { ComponentProps } from "react";
import { workshopUrl } from "@/lib/home-links";
import { PortfolioFrame } from "./portfolio-frame";

export function PortfolioShell(props: Omit<ComponentProps<typeof PortfolioFrame>, "workshop">) {
  return <PortfolioFrame {...props} workshop={workshopUrl()} />;
}
