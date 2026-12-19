import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getPortfolio } from "@/content";
import { isLocale } from "@/i18n/routing";
import { HomeAnchors } from "@/components/home-anchors";
import { PortfolioShell } from "@/components/portfolio-shell";
import { HOME_SERVICE_LINKS, workshopUrl } from "@/lib/home-links";

function ServiceIcon({ service }: { service: "blog" | "devhub" | "hiro" }) {
  return <svg className={`home-service-icon home-icon-${service}`} viewBox="0 0 34 34"
    aria-hidden="true" stroke="currentColor" strokeWidth="1.9" strokeLinejoin="round" strokeLinecap="round">
    {service === "blog" && <>
      <path d="M2 5Q9 2 17 7 24 2 32 5V29Q24 26 17 31 10 26 2 29Z" />
      <path d="M17 7v24" fill="none" />
      <path d="M25 5v11l3-3V5" fill="currentColor" strokeWidth="1.6" />
    </>}
    {service === "devhub" && <>
      <path d="M4 3h26v18l-9 9H4Z" />
      <path d="M21 30v-9h9M10 11h14m-14 5h9" fill="none" />
    </>}
    {service === "hiro" && <>
      <path d="M19 30H5V3h16l6 6v6M20 3v7h7M10 11h5m-5 5h6" />
      <circle cx="24" cy="23" r="6.4" />
      <path d="m28 27 5 5" fill="none" />
    </>}
  </svg>;
}

function FlightArt() {
  return <div className="flight-art" aria-hidden="true">
    <svg className="flight-trail-wide" viewBox="0 0 348 120" fill="none">
      <path d="M2 111C136 122 276 6 204 2C150-1 155 123 346 5" />
    </svg>
    <svg className="flight-trail-narrow" viewBox="0 0 58 53" fill="none">
      <path d="M2 49Q29 38 24 18C19 4 2 13 11 25Q26 39 56 2" />
    </svg>
    <span className="flight-plane" />
  </div>;
}

function ExperimentIllustration({ korean }: { korean: boolean }) {
  return <div className="experiment-art" aria-hidden="true">
    <span>{korean ? "철새" : "Bird"}</span>
    <span>{korean ? "나침반" : "Compass"}</span>
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
      <path d="M12 1v22M1 12h22M4 4l16 16M4 20 20 4" />
    </svg>
  </div>;
}

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const ko = locale === "ko";
  const opposite = ko ? "en" : "ko";
  const data = getPortfolio(locale);
  const workshop = workshopUrl();
  const laboratory = new URL("#lab", workshop).href;
  const experiment = new URL("/lab/serendipity", workshop).href;
  const services = [
    { id: "blog", name: "Blog", href: HOME_SERVICE_LINKS.blog, description: ko ? "개발하다 막힌 곳과 풀어낸 방법을 씁니다." : "I write about what got in my way and how I solved it." },
    { id: "devhub", name: "DevHub", href: workshop, description: ko ? "아이디어가 자라는 과정을 남깁니다." : "I keep notes on how ideas take shape." },
    { id: "hiro", name: "HIRO", href: HOME_SERVICE_LINKS.hiro[locale], description: ko ? "이력서에서 면접 질문을 찾아보세요." : "Find interview questions in a résumé." },
  ] as const;

  return <PortfolioShell locale={locale} current="home">
    <HomeAnchors locale={locale} articleIds={data.writing.map(post => post.id)} />
    <main id="main-content" className="landing" tabIndex={-1}>
      <section id="hero" className="flight-hero" aria-labelledby="hero-title">
        <FlightArt />
        <h1 id="hero-title" lang="en">youngwon</h1>
        <p className="flight-greeting">{ko ? "안녕하세요, 백엔드 개발자 김영원입니다." : "Hi, I’m Youngwon Kim, a backend engineer."}</p>
        <p className="flight-intro">
          <span>{ko ? "궁금한 건 직접 만들어 봅니다." : "I build things I’m curious about."}</span>{" "}
          <span>{ko ? "재밌는 건 같이 씁니다." : "I share the things that are fun to use."}</span>
        </p>
      </section>

      <ul id="services" className="home-services" role="list" aria-label={ko ? "운영 중인 서비스" : "Services I run"}>
        {services.map(service => <li key={service.id}>
          <Link className="home-service" href={service.href}>
            <ServiceIcon service={service.id} />
            <span className="home-service-name">{service.name}</span>
            <ArrowUpRight className="home-service-arrow" aria-hidden="true" />
            <span className="home-service-description">{service.description}</span>
          </Link>
        </li>)}
      </ul>

      <section className="home-workshop" aria-labelledby="home-workshop-title">
        <div className="home-workshop-heading">
          <h2 id="home-workshop-title">{ko ? "작업실에서" : "From the workshop"}</h2>
          <p>{ko ? "지금 써볼 수 있는 실험" : "An experiment you can try"}</p>
          <a className="home-workshop-all" href={laboratory}>
            {ko ? "전체 보기" : "View all"}<ArrowUpRight aria-hidden="true" />
          </a>
        </div>
        <div className="home-experiment">
          <ExperimentIllustration korean={ko} />
          <div className="home-experiment-copy">
            <h3>Serendipity <span lang="en">Beta</span></h3>
            <p>{ko ? "단어를 마구 섞다 보면 뭐가 떠오를까?" : "What comes to mind when you mix up words?"}</p>
          </div>
          <a className="home-experiment-action" href={experiment}>
            {ko ? "직접 해보기" : "Try it yourself"}<ArrowUpRight aria-hidden="true" />
          </a>
        </div>
      </section>
    </main>
    <footer className="landing-footer" id="contact">
      <a href={`mailto:${data.contact.email}`}>{data.contact.email}</a>
      <Link href={`/${locale}/about`}>{ko ? "경력과 소개" : "Experience and about"}</Link>
      <Link href={`/${opposite}`} lang={opposite} hrefLang={opposite} aria-label={ko ? "English" : "한국어"}>{ko ? "EN" : "KO"}</Link>
    </footer>
  </PortfolioShell>;
}
