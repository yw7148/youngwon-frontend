# Portfolio Frontend

Youngwon Kim’s bilingual personal site. The home introduces Youngwon, links to
Blog, DevHub and HIRO, and features one DevHub experiment.

See the [design and route inventory](../../DESIGN.md),
[shared navigation](../../packages/site-dock/README.md), and
[third-party notices](THIRD_PARTY_NOTICES.md).

## Tech Stack

- Next.js App Router
- React 19
- TypeScript
- Tailwind CSS v4
- next-intl
- Shared Youngwon tokens and navigation with DevHub
- shadcn/ui-style primitives from the template

## Routes

- `/ko`, `/en` · Youngwon home
- `/ko/about`, `/en/about` · career, services, technical writing, stack, and contact
- `/ko/hiro`, `/en/hiro` · résumé review workspace
- `/admin` (requires an administrator session)
- `/account` (Google sign-in for portfolio users)

The root route redirects to `/ko` by default. English is available at `/en`.

## Content Rules

- Focus: Kotlin, Spring, backend architecture, infrastructure, performance, and
  AI/RAG service pipelines.
- Do not add GraphQL, Apollo, or e-commerce API placeholder skills/content.
- About introduces experience by company, followed by operated services, selected
  technical articles, the core stack, and contact information.
- Content is maintained statically in `src/content/portfolio.ko.tsx` and
  `src/content/portfolio.en.tsx`; no backend or environment variables are needed.
- Add only verified public article URLs to `writing` in both locales; do not
  substitute private repositories or placeholder URLs.

## Local Development

Run from the monorepo root.

```bash
npm ci
npm run dev
```

## Portfolio API project list

The [project-list example](../../examples/portfolio-sdk/README.md) installs the
pinned private SDK separately and runs synthetic tests and a public GET smoke
check. The public home reads its localized content from `src/content`.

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

Both `/admin` and `/account` validate their own app cookie before rendering
the signed-in page. If the cookie is missing or expired, a top-level
`prompt=none` request tries to restore the session once. Rejection returns to
the relevant Portfolio page with an explicit Google sign-in or account switch.
Account switching sends `prompt=select_account`. The public Portfolio, Blog and
SDK reads remain accessible without an account.

**공통 로그아웃** calls Auth Server 0.0.8 from the browser and clears both
Portfolio app cookies. A central response of `204` confirms shared sign-out.
On a failed central request, Portfolio clears its local sessions and offers a
retry. DevHub access tokens already issued can remain valid for up to five
minutes. Google account sign-in and sessions on other devices are separate.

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

Set `PORTFOLIO_DEVHUB_URL` to override the default public DevHub HTTPS URL for the target
environment. The link is omitted when the variable is unset. For a preview
use the dedicated DevHub preview URL; for production set
`https://devhub.youngwon.me` only after DNS, TLS and the DevHub deployment
are verified. DevHub links back to the Portfolio and Blog.
