export async function endCentralSession(issuer: string): Promise<boolean> {
  try {
    const response = await fetch(new URL("/session/logout", issuer), {
      method: "POST",
      credentials: "include",
      headers: { "X-Auth-Session": "logout" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
    });
    return response.status === 204;
  } catch {
    return false;
  }
}
