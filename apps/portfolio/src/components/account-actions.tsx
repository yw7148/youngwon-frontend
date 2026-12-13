"use client";

import { useEffect, useRef, useState } from "react";
import { endCentralSession } from "@youngwon/auth-client/browser";

export function AccountActions({ issuer, path, signedIn, unconfirmed, showLogout, english = false }: {
  issuer: string;
  path: "/admin" | "/account";
  signedIn: boolean;
  unconfirmed: boolean;
  showLogout: boolean;
  english?: boolean;
}) {
  const loggingOut = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<"local" | "both">();
  useEffect(() => {
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);
  const copy = english ? {
    signIn: "Sign in with Google",
    switchAccount: "Use a different Google account",
    signOut: "Sign out across apps",
    retry: "Retry sign-out across apps",
    pending: "Signing out…",
    localFailed: "The central session ended, but Portfolio could not clear its sessions. Try signing out again.",
    bothFailed: "Portfolio and the authentication server could not confirm sign-out. Try again.",
  } : {
    signIn: "Google로 로그인",
    switchAccount: "다른 Google 계정으로 로그인",
    signOut: "공통 로그아웃",
    retry: "공통 로그아웃 다시 시도",
    pending: "로그아웃 중…",
    localFailed: "중앙 세션은 종료됐지만 포트폴리오 세션을 지우지 못했습니다. 다시 시도해 주세요.",
    bothFailed: "포트폴리오와 인증 서버에서 로그아웃을 확인할 수 없습니다. 다시 시도해 주세요.",
  };

  async function logout() {
    if (loggingOut.current) return;
    loggingOut.current = true;
    setPending(true);
    setFailure(undefined);
    const central = await endCentralSession(issuer);
    try {
      const response = await fetch("/account/auth/logout", {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-Portfolio-Logout": central ? "complete" : "unconfirmed" },
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (response.status === 204) {
        window.location.replace(`${path}?logout=${central ? "complete" : "unconfirmed"}`);
        return;
      }
    } catch {
      // The browser cannot confirm its local sessions were cleared.
    }
    setFailure(central ? "local" : "both");
    loggingOut.current = false;
    setPending(false);
  }

  const button = "cursor-pointer rounded-md border px-4 py-2 text-sm font-medium hover:bg-muted disabled:cursor-wait";
  return (
    <>
      {failure && <p role="alert" className="text-muted-foreground">{failure === "local" ? copy.localFailed : copy.bothFailed}</p>}
      <div className="flex flex-wrap gap-3">
        {!signedIn && (
          <form action={`${path}/auth/login`}>
            <button type="submit" disabled={pending} className={button}>{copy.signIn}</button>
          </form>
        )}
        <form action={`${path}/auth/login`}>
          <input type="hidden" name="mode" value="switch" />
          <button type="submit" disabled={pending} className={button}>{copy.switchAccount}</button>
        </form>
        {(signedIn || showLogout || unconfirmed || failure) && (
          <button type="button" disabled={pending} onClick={() => void logout()} className={button}>
            {pending ? copy.pending : unconfirmed || failure ? copy.retry : copy.signOut}
          </button>
        )}
      </div>
    </>
  );
}
