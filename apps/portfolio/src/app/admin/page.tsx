import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PortfolioShell } from "@/components/portfolio-shell";
import { AccountActions } from "@/components/account-actions";
import { getAdminAuthConfig } from "@/lib/admin-auth";
import { readSession } from "@youngwon/auth-client/server";

export const metadata: Metadata = {
  title: "관리자",
  robots: { index: false, follow: false },
};

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; logout?: string }>;
}) {
  const [cookieStore, { error, logout }] = await Promise.all([cookies(), searchParams]);
  const config = getAdminAuthConfig();
  const result = config && cookieStore.get(config.logoutCookie)?.value;
  const unconfirmed = result === "unconfirmed";
  const session = config && !unconfirmed && readSession(config, cookieStore.get(config.sessionCookie)?.value);
  const loggedOut = logout === "complete" && result === "complete" && !session;
  if (config && !session && !error && !unconfirmed && !loggedOut) redirect("/admin/auth/login?mode=restore");

  const errorText = error === "denied" ? "이 Google 계정에는 관리자 권한이 없습니다." :
    error === "switch" ? "계정 전환을 완료하지 못했습니다." :
    error && error !== "required" ? "관리자 로그인에 실패했습니다." : undefined;

  return (
    <PortfolioShell locale={"ko"} current="admin">
      <main id="main-content" className="status-page space-y-5" tabIndex={-1}>
        <h1>포트폴리오 관리자</h1>
        {errorText && <p role="alert" className="text-muted-foreground">{errorText}</p>}
        {unconfirmed && <p role="alert" className="text-muted-foreground">포트폴리오에서 로그아웃했습니다. 중앙 로그아웃은 확인할 수 없습니다.</p>}
        {loggedOut && <p role="status" className="text-muted-foreground">공통 로그아웃을 완료했습니다.</p>}
        {session ? (
          <p className="text-muted-foreground">관리자 계정 {session.subject}으로 로그인했습니다.</p>
        ) : !errorText && !unconfirmed && !loggedOut && (
          <p className="text-muted-foreground">
            {config ? "관리자 권한이 있는 Google 계정으로 로그인해 주세요." : "관리자 로그인을 사용할 수 없습니다."}
          </p>
        )}
        {config && (
          <AccountActions issuer={config.issuer} path="/admin" signedIn={Boolean(session)}
            unconfirmed={unconfirmed} showLogout={error === "denied" || error === "switch"} />
        )}
        <Link href="/ko" prefetch={false} className="status-return font-medium">포트폴리오로 돌아가기</Link>
      </main>
    </PortfolioShell>
  );
}
