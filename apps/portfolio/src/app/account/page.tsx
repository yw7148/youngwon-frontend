import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PortfolioShell } from "@/components/portfolio-shell";
import { AccountActions } from "@/components/account-actions";
import { localeCookieName } from "@/i18n/routing";
import { getUserAuthConfig, type UserSession } from "@/lib/user-auth";
import { readSession } from "@youngwon/auth-client/server";

export const metadata: Metadata = {
  title: { absolute: "Account | Youngwon Kim" },
  robots: { index: false, follow: false },
};

export default async function AccountPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; logout?: string }>;
}) {
  const [cookieStore, { error, logout }] = await Promise.all([cookies(), searchParams]);
  const config = getUserAuthConfig();
  const result = config && cookieStore.get(config.logoutCookie)?.value;
  const unconfirmed = result === "unconfirmed";
  const session = config && !unconfirmed && readSession<UserSession>(config, cookieStore.get(config.sessionCookie)?.value);
  const loggedOut = logout === "complete" && result === "complete" && !session;
  if (config && !session && !error && !unconfirmed && !loggedOut) redirect("/account/auth/login?mode=restore");

  const english = cookieStore.get(localeCookieName)?.value === "en";
  const copy = english ? {
    title: "Your account",
    failed: "Google sign-in was unsuccessful. Try again.",
    denied: "This Google account cannot access Portfolio.",
    switchFailed: "The account switch could not be completed.",
    loggedOut: "Signed out across apps.",
    unconfirmed: "You signed out of Portfolio. We could not confirm sign-out at the authentication server.",
    unavailable: "Google sign-in is currently unavailable.",
    home: "Back to portfolio",
  } : {
    title: "내 계정",
    failed: "Google 로그인에 실패했습니다. 다시 시도해 주세요.",
    denied: "이 Google 계정으로 포트폴리오 계정에 접근할 수 없습니다.",
    switchFailed: "계정 전환을 완료하지 못했습니다.",
    loggedOut: "공통 로그아웃을 완료했습니다.",
    unconfirmed: "포트폴리오에서 로그아웃했습니다. 중앙 로그아웃은 확인할 수 없습니다.",
    unavailable: "현재 Google 로그인을 사용할 수 없습니다.",
    home: "포트폴리오로 돌아가기",
  };
  const errorText = error === "denied" ? copy.denied : error === "switch" ? copy.switchFailed :
    error && error !== "required" ? copy.failed : undefined;

  return (
    <PortfolioShell locale={english ? "en" : "ko"} current="account">
      <main id="main-content" className="status-page space-y-5" tabIndex={-1}>
        <h1>{copy.title}</h1>
        {errorText && <p role="alert" className="text-muted-foreground">{errorText}</p>}
        {unconfirmed && <p role="alert" className="text-muted-foreground">{copy.unconfirmed}</p>}
        {loggedOut && <p role="status" className="text-muted-foreground">{copy.loggedOut}</p>}
        {session && <p className="text-muted-foreground break-all">{session.email}</p>}
        {config ? (
          <AccountActions issuer={config.issuer} path="/account" signedIn={Boolean(session)} english={english}
            unconfirmed={unconfirmed} showLogout={error === "denied" || error === "switch"} />
        ) : <p className="text-muted-foreground">{copy.unavailable}</p>}
        <Link href={english ? "/en" : "/ko"} prefetch={false} className="status-return font-medium">
          {copy.home}
        </Link>
      </main>
    </PortfolioShell>
  );
}
