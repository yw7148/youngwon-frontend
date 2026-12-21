import { NextResponse, type NextRequest } from "next/server";
import { isLocale, localeCookieName, routing, type Locale } from "@/i18n/routing";

function getLocaleFromPathname(pathname: string): Locale | null {
  const [, segment] = pathname.split("/");

  return isLocale(segment) ? segment : null;
}

function withLocaleCookie(response: NextResponse, locale: Locale) {
  response.cookies.set(localeCookieName, locale, {
    path: "/",
    maxAge: 31536000,
    sameSite: "lax",
  });

  return response;
}

function redirectToDefaultLocale(request: NextRequest) {
  const url = request.nextUrl.clone();
  const pathname = url.pathname === "/" ? "" : url.pathname;

  const previous = request.cookies.get(localeCookieName)?.value;
  const locale = previous && isLocale(previous) ? previous : routing.defaultLocale;
  url.pathname = `/${locale}${pathname}`;

  return withLocaleCookie(NextResponse.redirect(url), locale);
}

export function proxy(request: NextRequest) {
  const locale = getLocaleFromPathname(request.nextUrl.pathname);

  if (locale) {
    return withLocaleCookie(NextResponse.next(), locale);
  }

  return redirectToDefaultLocale(request);
}

export const config = {
  matcher: "/((?!(?:admin|account)(?:/|$)|api|trpc|_next|_vercel|.*\\..*).*)",
};
