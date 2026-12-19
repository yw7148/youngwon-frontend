"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";
import { ArrowLeft } from "lucide-react";
import { PortfolioFrame } from "@/components/portfolio-frame";

const subscribe = () => () => {};
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function NotFoundContent({ workshop }: { workshop: string }) {
  const pathname = usePathname();
  // Next statically prerenders the generic 404 without a request pathname.
  const hydrated = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  const ko = !hydrated || pathname?.split("/")[1] !== "en";
  const locale = ko ? "ko" : "en";

  return (
    <PortfolioFrame locale={locale} workshop={workshop}>
      <main id="main-content" className="status-page space-y-4" tabIndex={-1}>
        <h1>{ko ? "페이지를 찾을 수 없어요" : "Page not found"}</h1>
        <p className="text-muted-foreground">{ko ? "이 주소의 페이지가 이동했거나 사라졌을 수 있어요." : "The page at this address may have moved or been removed."}</p>
        <Link className="status-return font-medium" href={`/${locale}`}>
          <ArrowLeft size={17} aria-hidden="true" />{ko ? "홈으로 돌아가기" : "Back to home"}
        </Link>
      </main>
    </PortfolioFrame>
  );
}
