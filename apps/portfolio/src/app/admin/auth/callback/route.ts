import type { NextRequest } from "next/server";
import { exchangeAdminCode, getAdminAuthConfig } from "@/lib/admin-auth";
import { getUserAuthConfig } from "@/lib/user-auth";
import { completeLogin } from "@youngwon/auth-client/server";

export async function GET(request: NextRequest) {
  const config = getAdminAuthConfig();
  if (!config) return new Response("Administrator sign-in is unavailable.", { status: 503 });

  return completeLogin(request, config, (code, flow) => exchangeAdminCode(config, code, flow), getUserAuthConfig());
}
