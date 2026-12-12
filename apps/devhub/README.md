# Devhub

Public editorial development journal and separately gated administrator workroom for DevHub tasks. The API and its deployment
remain in the [Devhub backend repository](https://github.com/yw7148/devhub).

## Source and API contract

The UI was imported from [devhub@a44bf69](https://github.com/yw7148/devhub/tree/a44bf690fe233cb0237646eb260580ac7d96e5fe/frontend).
The type snapshot in `src/api-contract.ts` follows
[Devhub's worktable API contract](https://github.com/yw7148/devhub/blob/24042f39e77eae4f787a20adc34519426ae993ba/shared/api.ts).
The backend owns the contract. Update the snapshot and validate compatibility
when the backend contract changes.

- `GET /api/summary` returns status counts and up to ten recent tasks; the frontend only calls it inside the authorized workroom.
- `GET /api/tasks` returns the owner's conversation list.
- `POST /api/tasks` accepts a new task (`task: null`) or a follow-up message and
  returns HTTP 202 with its task ID. An active task can return HTTP 409.
- `GET /api/notes` lists private notes; `POST /api/notes` creates one with `{memo}`.
  `PUT /api/notes/{id}` edits it and `DELETE /api/notes/{id}` deletes it (409
  while published).
- Owner-only `PUT /api/tasks/{id}/publication` and
  `PUT /api/notes/{id}/publication` accept separately authored
  `{title, memo, link}` and return a public note. DELETE on that route
  unpublishes it without deleting the private source. Existing publications
  appear as optional `publication` in the private task/note lists.
- Anonymous `GET /api/public/notes` returns only
  `{id, title, memo, link, publishedAt}[]`. Public IDs are independent UUIDs,
  not private source IDs. The web client does not send credentials to this
  endpoint. The backend's integer IDs are parsed losslessly in the protected
  module to preserve legacy SQLite IDs.

Deployment depends on [DevHub PR #11](https://github.com/yw7148/devhub/pull/11)
and [Gateway PR #8](https://github.com/yw7148/gateway-server/pull/8) being
deployed with the new routes and CORS before this UI is released.

The browser calls the Gateway, which verifies and authorizes the owner's Bearer
access token for the protected endpoints. The Gateway forwards approved requests
to the private Devhub API according to its existing authorization policy.

## Product designer interview

Open a saved private memo in the administrator worktable and choose
**제품 설계자와 다듬기**. The first question is requested explicitly. Responses
appear one question at a time with a product promise draft. Save direct edits
before continuing the interview or confirming the promise. Confirmed values
remain attached to that memo and can be read or reopened for editing.

The private module uses the coordinated ADMIN contract under
`/api/interviews/notes/{noteId}`. GET reads the interview and polls asynchronous
work. POST starts an interview or submits an answer or retry. PUT saves
fields or confirms/reopens the draft. Mutations include a request UUID and
session mutations also use the current revision. The DevHub backend owns
persistence, verified evidence, edit locks and tool-isolated Hermes execution.
The Gateway must route and authorize these paths before live interviews can
run. The public note projection stays independent of interview data.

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

The public homepage is a worktable of manually selected notes in `src/notes.ts`
and intentionally published notes fetched from the anonymous projection.
Each curated note links directly to a public merged change or a published blog
post; the public homepage is not a live task list. The CDN work is represented by a single note linked to
[merged PR #31](https://github.com/yw7148/youngwon-frontend/pull/31).
The page makes no task API calls and displays no private operational metadata.
The administrator writes a separate public title, memo and optional HTTPS
link, reviews the preview and explicitly commits publication; private text
is never auto-populated. Update and unpublish are available in the source
detail. Public rendering projects the public fields only, with no source data,
and refreshes on page focus/history restore.

The public dock shares `packages/site-dock/dock.css` with Portfolio, matching
the Blog dock dimensions, positioning, interaction, palette and breakpoints.
The notes are in reading order in the DOM, with CSS-only placement on larger
screens. Opening a note uses a native modal dialog; Escape or the close button
returns focus to the originating note.

`build:private` bundles the personal worktable, conversation and notes editor as one module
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
or authorization failure. Tokens, unsaved drafts and task responses are not persisted in browser
storage. A refresh requires reauthentication by design; saved tasks, notes and
publications persist on the server. The public bundle includes only the anonymous home and the login gate.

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

### Synthetic browser verification

Run the CI browser flow locally with Node 24:

```sh
npx playwright install chromium
npm run test:browser --workspace=devhub-frontend
```

The script launches an isolated, synthetic loopback API and Vite server with a
fixture-only owner key. It tests login, opening an actual task response,
follow-up and new task submission, polling, private note creation/search/edit/
delete, preview before any publication request, explicit publish/edit/unpublish
for tasks and notes, anonymous isolation, reload/re-login persistence, keyboard
focus, mobile touch and logout. The synthetic interview fixture covers explicit
start, quoted answer evidence, draft updates, retained edits, request replay,
confirm/reopen, per-note isolation, an in-flight response during a note switch,
configuration failure, model-stage retry and a mobile interview. CI uses the contract fixture; to test the real
backend implementation locally, build the coordinated DevHub backend and set
`DEVHUB_BACKEND_DIR` to its `backend` directory. The script will start it with
a fresh temporary SQLite database and synthetic Hermes server, never an existing
DB or real account.

Optional `DEVHUB_CAPTURE_DIR` writes **synthetic-only** desktop/mobile captures
and public projection previews; `DEVHUB_CHROME` can specify an installed Chrome.
Do not capture or publish operational conversations. The test uses the
development-only key gate; actual OIDC rollout remains a separate smoke check.

### Browser verification with an isolated Hermes candidate

Start the candidate Gateway and DevHub API on loopback with a disposable database,
a separate tool- and memory-isolated Hermes, and a local inference model. Follow
the backend's product designer setup in [DevHub PR #13](https://github.com/yw7148/devhub/pull/13)
and the authorization rules in [Gateway PR #10](https://github.com/yw7148/gateway-server/pull/10).
Allow the local Vite origin in the candidate Gateway's CORS configuration.

With Node 24 and a Playwright Chromium installation, run this from `apps/devhub`.
Provide the Gateway origin, synthetic ADMIN and USER tokens, and capture directory
through an untracked, private environment file. Use `DEVHUB_LIVE_GATEWAY`,
`DEVHUB_LIVE_ADMIN_TOKEN`, `DEVHUB_LIVE_USER_TOKEN`, and `DEVHUB_CAPTURE_DIR`.
The frontend defaults to `http://127.0.0.1:5173`; `DEVHUB_LIVE_FRONTEND_PORT`
can select another permitted loopback port. `DEVHUB_CHROME` can point to an
installed Chrome for the test.

```sh
node --env-file=/path/to/isolated-browser.env scripts/browser-interview-live.mjs
```

The script uses the development administrator key form with the synthetic JWT.
It creates two synthetic notes, uses the workroom controls to send model requests,
checks the source of the returned success criterion, confirms and reopens the
draft, and verifies the Gateway's anonymous and ordinary-account denial.
The capture directory receives desktop and mobile PNGs and the synthetic
questions, draft fields, and HTTP status checks in `interview-live-result.json`.
For a byte-for-byte rerun of the original synthetic memo, set
`DEVHUB_LIVE_REPLAY_FILE` to its JSON evidence containing `memo` and `answers`.
Use a fresh database and capture directory for each run. The separate
`test:browser` CI command continues to use a contract fixture.
