# Portfolio Frontend

Template-first portfolio frontend for Youngwon Kim.

## Design Source

This branch intentionally starts from a public/free OSS portfolio template instead
of a custom design.

- Template: `dillionverma/portfolio`
- Source: https://github.com/dillionverma/portfolio
- License: MIT
- Notice: see `THIRD_PARTY_NOTICES.md`

Paid templates or paid component packs are not used in this implementation.

## Tech Stack

- Next.js App Router
- React 19
- TypeScript
- Tailwind CSS v4
- next-intl
- Motion for React
- shadcn/ui-style primitives from the template
- Magic UI public dock/fade/grid modules from the template

## Routes

- `/en`
- `/ko`
- `/admin` (requires an administrator session)
- `/account` (Google sign-in for portfolio users)

The root route redirects to `/ko` by default. English is available at `/en`.

## Content Rules

- Focus: Kotlin, Spring, backend architecture, infrastructure, performance, and
  AI/RAG service pipelines.
- Do not add GraphQL, Apollo, or e-commerce API placeholder skills/content.
- Home introduces experience by company before the featured project case,
  a short related case that links directly to its article, and the blog archive.
  Technical writing and publicly operated projects follow.
- Content is maintained statically in `src/content/portfolio.ko.tsx` and
  `src/content/portfolio.en.tsx`; no backend or environment variables are needed.
- Add a verified public article URL to a case's optional `article: { label, href }`
  field in both locales when the detailed post is published. Omit the field
  while unpublished; do not substitute private repositories or placeholder URLs.
- Technical posts live in `writing`, separate from `featuredCase` and `relatedCase`.

## Local Development

Run from the monorepo root.

```bash
npm ci
npm run dev
```

## Environment

Public portfolio routes need no environment variables. To enable `/admin`,
copy `apps/portfolio/.env.example` to `apps/portfolio/.env.local`, fill in `AUTH_CLIENT_SECRET`, and set
`PORTFOLIO_ADMIN_SESSION_SECRET` to a fresh value from `openssl rand -hex 32`.
Use the same issuer, audience, client ID, and client secret as the Auth Server.
Keep these settings server-side.

### Administrator login

Start the Auth Server with the callback registered for the portfolio frontend.
Run this in the Auth Server checkout.

```bash
SPRING_PROFILES_ACTIVE=local \
  AUTH_CLIENT_REDIRECT_URI=http://127.0.0.1:3000/admin/auth/callback \
  ./gradlew bootRun
```

Set the frontend's `AUTH_CLIENT_SECRET` to the Auth Server's local client
secret (`local-client-secret` with its local defaults). Run `npm run dev` from
the monorepo root and open `http://127.0.0.1:3000/admin`. Use the local Auth Server
administrator account to sign in. A successful callback returns to `/admin`
with an HttpOnly session cookie scoped to the portfolio host. The cookie expires
by the earlier of the ID token and access token expiration times.

Use HTTPS origins in deployed environments. Register the exact callback
`<PORTFOLIO_ADMIN_ORIGIN>/admin/auth/callback` in the Auth Server. The issuer
must be reachable from the user's browser and the Next.js server.

### Google sign-in

The Auth Server integrates with Google. Register the Google callback
`<AUTH_ISSUER_URI>/login/oauth2/code/google` in Google Cloud and configure Google's
client credentials in the Auth Server.

Set `PORTFOLIO_USER_ORIGIN`, `AUTH_USER_CLIENT_ID` and `AUTH_USER_CLIENT_SECRET`
in `apps/portfolio/.env.local`. Set `AUTH_ISSUER_URI` and `AUTH_API_AUDIENCE` to
the shared Auth Server values. Generate a separate
`PORTFOLIO_USER_SESSION_SECRET` with `openssl rand -hex 32`.

The default Auth Server local user client is `portfolio-user` with
`local-user-client-secret`; its registered callback is
`http://127.0.0.1:3000/account/auth/callback`. For deployment, register the
exact HTTPS callback `<PORTFOLIO_USER_ORIGIN>/account/auth/callback`.

Open `/account` to sign in through the Auth Server, verify the user's email,
and sign out of the portfolio session. Both `/admin` and `/account` use JWTs
issued by the Auth Server, with distinct client IDs, roles, and browser
session cookies. The session lifetime is bounded by the Auth Server's access
token expiration. Signing out of a portfolio session permits SSO on the next
login. To switch between the administrator and regular user accounts, sign
out of the central Auth Server session before starting the other login.

## Deployment Notes

The app is expected to deploy as a Next.js project on Vercel.

- Framework preset: `Next.js`
- Root Directory: `apps/portfolio`
- Include source files outside the Root Directory: enabled
- Build command: `npm run build`
- Output directory: Vercel default for Next.js
- Public routes: `/en`, `/ko`

If a deployment is `READY` but the public URL returns Vercel
`x-vercel-error: NOT_FOUND`, first check Vercel project settings rather than
environment variables:

- Domains for `youngwon.me` and `portfolio.youngwon.me` are assigned to this
  project and show `Valid Configuration`.
- Production Deployment Protection is disabled or intentionally configured for
  public access.
- The production alias points to the latest ready deployment.

## Verification

Run from the monorepo root.

```bash
npm run lint
npm run build
```

## DevHub navigation

Set `PORTFOLIO_DEVHUB_URL` to the reachable HTTPS DevHub URL for the target
environment. The link is omitted when the variable is unset. For a preview
use the dedicated DevHub preview URL; for production set
`https://devhub.youngwon.me` only after DNS, TLS and the DevHub deployment
are verified. DevHub links back to the Portfolio and Blog.
