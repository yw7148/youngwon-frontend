# Devhub

React dashboard and owner workroom for Devhub tasks. The API and its deployment
remain in the [Devhub backend repository](https://github.com/yw7148/devhub).

## Source and API contract

The UI was imported from [devhub@a44bf69](https://github.com/yw7148/devhub/tree/a44bf690fe233cb0237646eb260580ac7d96e5fe/frontend).
The type snapshot in `src/api-contract.ts` comes from
[`shared/api.ts` at the same commit](https://github.com/yw7148/devhub/blob/a44bf690fe233cb0237646eb260580ac7d96e5fe/shared/api.ts).
The backend owns the contract. Update the snapshot and validate compatibility
when the backend contract changes.

- `GET /api/summary` returns public status counts and up to ten recent tasks.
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

Open `http://localhost:5173/` for the public dashboard or
`http://localhost:5173/workspace` for the workroom. The Vite development proxy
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
The app's `vercel.json` rewrites `/workspace` and `/auth/callback` to the SPA.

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

Verify public summary, direct SPA routes, OIDC callback, authenticated task list,
task submissions and polling, 401/403 responses, and app logout before rollout.
