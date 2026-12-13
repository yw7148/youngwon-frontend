import "server-only";

import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createPublicKey,
  randomBytes,
  verify,
} from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";

const flowLifetimeSeconds = 300;
const requestTimeoutMs = 5000;

type LoginConfig = NonNullable<ReturnType<typeof configureLogin>>;
type TimedValue = { expiresAt: number };
type LoginMode = "restore" | "switch" | "sign-in";
export type LogoutResult = "complete" | "unconfirmed";
export type LoginFlow = TimedValue & { state: string; nonce: string; verifier: string; mode: LoginMode };
export type OidcSession = TimedValue & { subject: string };
type Jwk = { kid: string; kty: string; alg?: string; use?: string; n: string; e: string };
type Claims = Record<string, unknown> & { exp: number; sub: string };

function parseOrigin(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    const supportedScheme = url.protocol === "https:" || (loopback && url.protocol === "http:");
    if (!supportedScheme || url.pathname !== "/" || url.search || url.hash || url.username || url.password) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

export function configureLogin(options: {
  origin: string | undefined;
  issuer: string | undefined;
  clientId: string | undefined;
  clientSecret: string | undefined;
  audience: string | undefined;
  secret: string | undefined;
  path: string;
  cookieId: string;
}) {
  const origin = parseOrigin(options.origin);
  const issuer = parseOrigin(options.issuer);
  const { clientId, clientSecret, audience, secret, path, cookieId } = options;
  if (!origin || !issuer || !clientId?.trim() || !clientSecret?.trim() || !audience?.trim() ||
      !secret || !/^[a-f\d]{64}$/i.test(secret)) {
    return null;
  }

  const secure = origin.protocol === "https:";
  if (secure && issuer.protocol !== "https:") return null;

  const cookiePrefix = secure ? "__Host-" : "";
  return {
    origin: origin.origin,
    host: origin.host,
    issuer: issuer.origin,
    clientId,
    clientSecret,
    audience,
    key: Buffer.from(secret, "hex"),
    path,
    redirectUri: new URL(`${path}/auth/callback`, origin).href,
    flowCookie: `${cookiePrefix}portfolio-${cookieId}-flow`,
    sessionCookie: `${cookiePrefix}portfolio-${cookieId}-session`,
    cookieOptions: { httpOnly: true, secure, sameSite: "lax" as const, path: secure ? "/" : path },
    logoutCookie: `${cookiePrefix}portfolio-logout-result`,
  };
}

function now() {
  return Math.floor(Date.now() / 1000);
}

function cookieContext(config: LoginConfig, name: string) {
  return Buffer.from(JSON.stringify([name, config.origin, config.issuer, config.clientId, config.audience]));
}

function seal(config: LoginConfig, name: string, value: TimedValue) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", config.key, iv);
  cipher.setAAD(cookieContext(config, name));
  const ciphertext = Buffer.concat([cipher.update(JSON.stringify(value)), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

function unseal<T extends TimedValue>(config: LoginConfig, name: string, cookie?: string): T | null {
  if (!cookie) return null;
  try {
    const bytes = Buffer.from(cookie, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", config.key, bytes.subarray(0, 12));
    decipher.setAAD(cookieContext(config, name));
    decipher.setAuthTag(bytes.subarray(12, 28));
    const plaintext = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]);
    const value = JSON.parse(plaintext.toString("utf8")) as T;
    return value.expiresAt > now() ? value : null;
  } catch {
    return null;
  }
}

export function authRedirect(url: URL) {
  return NextResponse.redirect(url, {
    status: 303,
    headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
  });
}

export function startLogin(request: NextRequest, config: LoginConfig, authorize: URL, scope: string) {
  const requestedMode = request.nextUrl.searchParams.get("mode");
  const mode = requestedMode === "restore" || requestedMode === "switch" ? requestedMode : "sign-in";
  if (request.headers.get("host")?.toLowerCase() !== config.host) {
    const canonical = new URL(`${config.path}/auth/login`, config.origin);
    canonical.searchParams.set("mode", mode);
    return authRedirect(canonical);
  }
  if (mode === "restore" && request.cookies.get(config.logoutCookie)?.value === "unconfirmed") {
    return authRedirect(new URL(config.path, config.origin));
  }

  const flow: LoginFlow = {
    state: randomBytes(32).toString("base64url"),
    nonce: randomBytes(32).toString("base64url"),
    verifier: randomBytes(32).toString("base64url"),
    expiresAt: now() + flowLifetimeSeconds,
    mode,
  };
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope,
    state: flow.state,
    nonce: flow.nonce,
    code_challenge: createHash("sha256").update(flow.verifier).digest("base64url"),
    code_challenge_method: "S256",
  }).toString();
  if (mode === "restore") authorize.searchParams.set("prompt", "none");
  if (mode === "switch") authorize.searchParams.set("prompt", "select_account");

  const response = authRedirect(authorize);
  const flowCookie = `${config.flowCookie}-${flow.state}`;
  response.cookies.set(flowCookie, seal(config, flowCookie, flow), {
    ...config.cookieOptions,
    maxAge: flowLifetimeSeconds,
  });
  return response;
}

export function readSession<T extends OidcSession>(config: LoginConfig, cookie: string | undefined) {
  return unseal<T>(config, config.sessionCookie, cookie);
}

export function clearSession(response: NextResponse, config: LoginConfig) {
  response.cookies.set(config.sessionCookie, "", { ...config.cookieOptions, maxAge: 0 });
}

export function setLogoutResult(response: NextResponse, config: LoginConfig, result?: LogoutResult) {
  const maxAge = result === "unconfirmed" ? 7 * 24 * 60 * 60 : result === "complete" ? 60 : 0;
  response.cookies.set(config.logoutCookie, result ?? "", {
    ...config.cookieOptions, path: "/", maxAge,
  });
}

export function clearLoginFlows(request: NextRequest, response: NextResponse, config: LoginConfig) {
  for (const { name } of request.cookies.getAll()) {
    if (name === config.flowCookie || name.startsWith(`${config.flowCookie}-`)) {
      response.cookies.set(name, "", { ...config.cookieOptions, maxAge: 0 });
    }
  }
}

export async function completeLogin(
  request: NextRequest,
  config: LoginConfig,
  exchangeCode: (code: string, flow: LoginFlow) => Promise<OidcSession>,
  siblingConfig: LoginConfig | null,
) {
  const failure = (error: string) => authRedirect(new URL(`${config.path}?error=${error}`, config.origin));
  const params = request.nextUrl.searchParams;
  const state = params.get("state");
  if (request.headers.get("host")?.toLowerCase() !== config.host || !state || !/^[\w-]{43}$/.test(state)) {
    return failure("login");
  }
  const namedCookie = `${config.flowCookie}-${state}`;
  // A callback may still be in flight when a build with per-state cookies goes live.
  const flowCookie = request.cookies.has(namedCookie) ? namedCookie : config.flowCookie;
  const flow = unseal<LoginFlow>(config, flowCookie, request.cookies.get(flowCookie)?.value);
  if (!flow || state !== flow.state) return failure("login");

  const code = params.get("code");
  const error = params.get("error");
  const switchDenied = flow.mode === "switch" && error === "access_denied";
  let response = failure(error === "login_required" && flow.mode === "restore" ? "required" :
    error === "access_denied" ? (switchDenied ? "switch" : "denied") : "login");
  if (flow.mode === "restore" && request.cookies.get(config.logoutCookie)?.value === "unconfirmed") {
    response = authRedirect(new URL(config.path, config.origin));
  } else if (switchDenied) {
    // The issuer uses access_denied for both cancellation and a newly selected account without access.
    clearSession(response, config);
    if (siblingConfig?.origin === config.origin) clearSession(response, siblingConfig);
  } else if (code && !params.has("error")) {
    try {
      const session = await exchangeCode(code, flow);
      response = authRedirect(new URL(config.path, config.origin));
      setSession(response, config, session);
      if (request.cookies.has(config.logoutCookie)) setLogoutResult(response, config);
      if (siblingConfig?.origin === config.origin) {
        const sibling = readSession(siblingConfig, request.cookies.get(siblingConfig.sessionCookie)?.value);
        if (flow.mode === "switch" || (sibling && sibling.subject !== session.subject)) {
          clearSession(response, siblingConfig);
        }
      }
    } catch {
      // Keep provider errors and credentials out of the browser response.
      response = failure("login");
    }
  }
  response.cookies.set(flowCookie, "", { ...config.cookieOptions, maxAge: 0 });
  return response;
}

function setSession(response: NextResponse, config: LoginConfig, session: OidcSession) {
  response.cookies.set(config.sessionCookie, seal(config, config.sessionCookie, session), {
    ...config.cookieOptions,
    expires: new Date(session.expiresAt * 1000),
  });
}

function codeGrant(config: LoginConfig, code: string, flow: LoginFlow) {
  return new URLSearchParams({
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
    code_verifier: flow.verifier,
  });
}

async function fetchOAuthJson<T>(endpoint: string | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(endpoint, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(requestTimeoutMs),
    ...init,
  });
  if (!response.ok) throw new Error("OAuth request failed");
  return response.json();
}

async function fetchSigningKeys(endpoint: string | URL): Promise<Jwk[]> {
  const { keys } = await fetchOAuthJson<{ keys?: unknown }>(endpoint);
  if (!Array.isArray(keys)) throw new Error("Invalid JWKS");
  return keys;
}

function verifiedClaims(token: string, keys: Jwk[], issuer: string, audience: string): Claims {
  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Invalid JWT");
  const [header, payload, signature] = parts;
  const { alg, kid, crit } = JSON.parse(Buffer.from(header, "base64url").toString("utf8"));
  if (alg !== "RS256" || typeof kid !== "string" || !kid || crit !== undefined) {
    throw new Error("Unsupported JWT header");
  }

  const matches = keys.filter((key) => key.kid === kid && key.kty === "RSA" &&
    (key.alg === undefined || key.alg === alg) && (key.use === undefined || key.use === "sig"));
  if (matches.length !== 1) throw new Error("Unknown or ambiguous signing key");
  const { n, e } = matches[0];
  const key = createPublicKey({ key: { kty: "RSA", n, e }, format: "jwk" });
  if (!verify("RSA-SHA256", Buffer.from(`${header}.${payload}`), key, Buffer.from(signature, "base64url"))) {
    throw new Error("Invalid JWT signature");
  }

  const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const currentTime = now();
  if (claims.iss !== issuer || audiences.length !== 1 || audiences[0] !== audience ||
      typeof claims.sub !== "string" || !claims.sub || !Number.isSafeInteger(claims.exp) ||
      claims.exp <= currentTime || (claims.nbf !== undefined &&
      (!Number.isSafeInteger(claims.nbf) || claims.nbf > currentTime))) {
    throw new Error("Invalid JWT claims");
  }
  return claims;
}

function verifiedIdentity(
  token: string,
  keys: Jwk[],
  config: LoginConfig,
  flow: LoginFlow,
) {
  const claims = verifiedClaims(token, keys, config.issuer, config.clientId);
  if (claims.nonce !== flow.nonce || !Number.isSafeInteger(claims.iat) ||
      (claims.azp !== undefined && claims.azp !== config.clientId)) {
    throw new Error("Invalid ID token claims");
  }
  return claims;
}

function formEncode(value: string) {
  return new URLSearchParams({ value }).toString().slice("value=".length);
}

export async function exchangeServiceCode(config: LoginConfig, code: string, flow: LoginFlow, requiredRole: string) {
  const credentials = Buffer.from(`${formEncode(config.clientId)}:${formEncode(config.clientSecret)}`).toString("base64");
  const tokens = await fetchOAuthJson<Record<string, unknown>>(new URL("/oauth2/token", config.issuer), {
    method: "POST",
    headers: { Authorization: `Basic ${credentials}` },
    body: codeGrant(config, code, flow),
  });
  if (typeof tokens.id_token !== "string" || typeof tokens.access_token !== "string" ||
      typeof tokens.token_type !== "string" || tokens.token_type.toLowerCase() !== "bearer") {
    throw new Error("Missing OIDC tokens");
  }

  const keys = await fetchSigningKeys(new URL("/oauth2/jwks", config.issuer));
  const identity = verifiedIdentity(tokens.id_token, keys, config, flow);
  const access = verifiedClaims(tokens.access_token, keys, config.issuer, config.audience);
  const accessHash = createHash("sha256").update(tokens.access_token).digest().subarray(0, 16).toString("base64url");
  if (identity.sub !== access.sub ||
      (identity.at_hash !== undefined && identity.at_hash !== accessHash) ||
      !Array.isArray(access.roles) || !access.roles.includes(requiredRole)) {
    throw new Error("Required service role is missing");
  }
  return { identity, expiresAt: Math.min(identity.exp, access.exp) };
}
