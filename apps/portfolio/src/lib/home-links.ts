export const SERVER_MAP_BASE_URL = "https://devhub.youngwon.me/lab/server-map";

export const HOME_SERVICE_LINKS = {
  blog: "https://blog.youngwon.me/",
  devhub: "https://devhub.youngwon.me/",
  hiro: {
    ko: "/ko/hiro",
    en: "/en/hiro",
  },
} as const;

export const SERVER_MAP_SIMULATION_LINKS = {
  concertReservation: `${SERVER_MAP_BASE_URL}?project=concert-reservation`,
  danjine: `${SERVER_MAP_BASE_URL}?project=danjine`,
} as const;

export function formatServiceDestination(href: string, baseUrl: string): string {
  const url = new URL(href, baseUrl);

  if (url.pathname === "/" && !url.search) {
    return url.hostname;
  }

  return `${url.hostname}${url.pathname}${url.search}`;
}

export function workshopUrl() {
  const configured = process.env.PORTFOLIO_DEVHUB_URL?.trim();
  return configured && URL.canParse(configured) && new URL(configured).protocol === "https:"
    ? configured : HOME_SERVICE_LINKS.devhub;
}
