# Devhub

Public editorial development journal and separately gated administrator workroom for DevHub tasks. The API and its deployment
remain in the [Devhub backend repository](https://github.com/yw7148/devhub).

## Source and API contract

The UI was imported from [devhub@a44bf69](https://github.com/yw7148/devhub/tree/a44bf690fe233cb0237646eb260580ac7d96e5fe/frontend).
The type snapshot in `src/api-contract.ts` comes from
[`shared/api.ts` at the same commit](https://github.com/yw7148/devhub/blob/a44bf690fe233cb0237646eb260580ac7d96e5fe/shared/api.ts).
The backend owns the contract. Update the snapshot and validate compatibility
when the backend contract changes.

- `GET /api/summary` returns status counts and up to ten recent tasks; the frontend only calls it inside the authorized workroom.
- `GET /api/tasks` returns the owner's conversation list.
- `POST /api/tasks` accepts a new task (`task: null`) or a follow-up message and
  returns HTTP 202 with its task ID. An active task can return HTTP 409.

The browser calls the Gateway, which verifies and authorizes the owner's Bearer
access token for the protected endpoints. The Gateway forwards approved requests
to the private Devhub API according to its existing authorization policy.

## Local development

Use Node.js 24 and run commands from the repository root.

```sh
npm ci
npm run dev:devhub
npm run build --workspace=devhub-frontend
npm run lint
npm run build
```

Open `http://localhost:5173/` for the public journal or
`http://localhost:5173/admin` for the administrator gate. The legacy
`/workspace` and `/auth/callback` URLs remain supported. The Vite development proxy
forwards local `/api` calls to `http://127.0.0.1:8081`. An explicit
`VITE_DEVHUB_API_ORIGIN` can point to a local test Gateway.

Copy `.env.example` to `.env.local` in this app to configure OIDC. The prior
development-only local key login remains available when the issuer is unset,
for use with the backend's local development mode. Register
`http://localhost:5173/auth/callback` separately with the Auth Server before
testing OIDC against it.

## Separate Vercel project

Set the Devhub project's Root Directory to `apps/devhub` in
`yw7148/youngwon-frontend`, select the Vite framework preset and Node.js 24.x,
and enable **Include source files outside of the Root Directory**. Use the
root `package-lock.json` with npm Workspaces. The build command is
`npm run build`, run from the app root, and the output directory is `dist`.
The app's `vercel.json` rewrites `/admin`, `/workspace` and `/auth/callback` to the SPA and sets private/no-store headers on those paths.

Configure these public, build-time environment variables per deployment:

| Variable | Production value |
| --- | --- |
| `VITE_DEVHUB_OIDC_ISSUER` | `https://auth.youngwon.me` (required for login) |
| `VITE_DEVHUB_OIDC_CLIENT_ID` | `devhub-web` (default) |
| `VITE_DEVHUB_API_ORIGIN` | `https://devhub-api.youngwon.me` (default) |

The public client uses Authorization Code with S256 PKCE and the `openid` scope.
Its registered production callback is
`https://devhub.youngwon.me/auth/callback`. The access token audience is
`devhub-api`. User tokens are held in memory and redirect state is kept in
sessionStorage. Logout clears this app session. The shared monorepo
`@youngwon/auth-client/server` is for Next.js confidential clients and encrypted
server-side cookies; this SPA uses `oidc-client-ts` with a public client.
Backend and identity-provider secrets must stay out of Vite variables.

Before production cutover, the Auth Server must register the client and allow the
required browser CORS origins. The Gateway must enable Devhub routing, CORS,
audience and owner authorization, and restricted private API connectivity. Use a
separately registered callback and origin for a preview that exercises real OIDC.
DNS and the existing production deployment are managed as separate rollout steps.
The Portfolio Vercel project continues to use `apps/portfolio`.

## Public and administrator boundary

The public homepage is a worktable of manually selected notes in `src/notes.ts`.
Each note links directly to a public merged change or a published blog post; it
is not a live task list. The CDN work is represented by a single note linked to
[merged PR #31](https://github.com/yw7148/youngwon-frontend/pull/31).
The page makes no task API calls and displays no private operational metadata.
Keep new notes grounded in publicly available artifacts; do not derive them
from workroom conversations or status data.

The public dock shares `packages/site-dock/dock.css` with Portfolio, matching
the Blog dock dimensions, positioning, interaction, palette and breakpoints.
The notes are in reading order in the DOM, with CSS-only placement on larger
screens. Opening a note uses a native modal dialog; Escape or the close button
returns focus to the originating note.

`build:private` bundles the existing workroom and status dashboard as one module
in `.private/admin.js`, outside `dist`. Vercel's install command generates
the module before function packaging, and its build command also generates it
for local/CI validation. The Vercel function `GET /api/admin-ui` includes that
file in its server-only package and resolves it relative to the deployed handler,
not the process working directory. Every request is checked against the configured
Gateway's owner-protected `GET /api/tasks`; only a successful JSON response
allows the module to be delivered. Neither task data nor upstream errors are
returned by this function. Both successful and denied responses are no-store.
Unexpected upstream failures and missing module errors log only fixed stage names
(no tokens, upstream bodies, or exception details).
The browser loads this module only after a successful owner authorization,
revokes the temporary module URL, and unmounts the workroom on logout, expiry,
or authorization failure. Tokens, drafts and task responses are not persisted.
The public bundle includes only the anonymous home and the login gate.

The Gateway must enforce owner authorization on **all** private endpoints,
including summary, and return no-store responses. The frontend gate is not a
replacement for Gateway/API authorization. Configure the same trusted Gateway
origin for the server function and browser; never put secrets in Vite variables.
The Vite development server implements the same gate locally and denies direct
serving of private sources and artifacts. Restart it after changing private UI.

Run `npm run test --workspace=devhub-frontend` after building to check the
authorization gate and public output. Verify public home, direct SPA routes,
OIDC callback, ordinary account denial, authenticated task list, task submissions,
polling, token expiry and logout before rollout. Real OIDC preview login still
requires an explicitly registered preview callback and Gateway CORS origin.
