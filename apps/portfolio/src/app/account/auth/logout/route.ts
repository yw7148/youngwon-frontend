import { NextResponse, type NextRequest } from "next/server";
import { getAdminAuthConfig } from "@/lib/admin-auth";
import { getUserAuthConfig } from "@/lib/user-auth";
import { clearLoginFlows, clearSession, setLogoutResult } from "@youngwon/auth-client/server";

export function POST(request: NextRequest) {
  const configs = [getUserAuthConfig(), getAdminAuthConfig()].filter(config => config !== null);
  const matching = configs.filter(config => request.headers.get("origin") === config.origin &&
    request.headers.get("host")?.toLowerCase() === config.host);
  const [config] = matching;
  const result = request.headers.get("x-portfolio-logout");
  if (!config || (result !== "complete" && result !== "unconfirmed")) {
    return new Response("Forbidden", { status: 403 });
  }

  const response = new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  for (const client of matching) {
    clearSession(response, client);
    clearLoginFlows(request, response, client);
  }
  setLogoutResult(response, config, result);
  return response;
}
