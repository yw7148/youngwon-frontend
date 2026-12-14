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
- The administrator composer sends `{memo, mode, requestId, roles?, classify?}` when creating a note.
  Record mode starts without model calls. Discussion and development request colleague opinions
  and AI categorization. A record can opt in to categorization without requesting colleagues.
- Private notes and tasks carry `category` and `categorySource`. A manual override uses
  `PUT /api/{notes|tasks}/{id}/category`. Public publication fields stay independent.
- The board polls the workshop inbox for unread author avatars. When a note opens,
  the thread focuses its first unread opinion. It submits fully displayed opinion IDs
  to `PUT /api/workshop/notes/{id}/read` using `{messageIds}`. Drafts, hidden tabs,
  the note board, and Scrum excerpts do not send read acknowledgments.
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

## Ethos public experiment

`/lab/ethos` uses the public UI and synthetic graph from
[Ethos at 0b722e2](https://github.com/yw7148/ethos/tree/0b722e2c6423e1a24fe0b0882914a17c6f4b0a42).
`ethos.html` comes from `data/lab.html`, and `src/ethos/` contains the
public graph, lab, keyword validator, node references and styles from `app/`
plus `data/map.mjs`. The MIT notice ships at `/licenses/ethos.txt`. To update,
review the corresponding files from a new public commit, carry forward the
same-origin client, return link, request cancellation, and tab session state,
then update the commit link and run the checks below.

The public browser sends `POST /api/lab/ethos/rewrite` with JSON
`{keyword, prompt}` and expects `{keyword, source: "qwen"}`. The UI displays
Ethos AI. A failure or cancellation leaves the selection, name and input
available for manual retry. The tab's session storage holds only changed
keywords and the previous names needed for undo, so both a rewrite and its
undo survive a reload. Drafts and failed inputs live in page memory.
A separate tab starts from the synthetic map.

The DevHub Vercel function reads the body through the Node runtime's Web
Request interface. It validates the request origin, JSON shape, 2 KiB body,
24-code-point keyword and 180-UTF-16-unit input. It rejects redirects and checks
the JSON and result from one fixed HTTPS `POST /api/rewrite` before returning
a success. All responses have `Cache-Control: no-store`. Public upstream
errors 400, 408, 413, 415, 422, 429, 503 and 504 retain their status and any
numeric `Retry-After` of up to one hour supplied by Ethos. Service
authentication failures return 502 with the same safe message as other
gateway failures. A server timer covers 31 seconds of upstream work, within the 40-second
Vercel function budget and the browser's 35-second deadline. Cancellation
propagates through the function's per-route Vercel cancellation setting and
outbound request signal.

Configure the function separately in each intended environment.

| Server variable | Purpose |
| --- | --- |
| `ETHOS_REWRITE_URL` | Fixed HTTPS URL with the exact `/api/rewrite` path |
| `ETHOS_SERVICE_TOKEN` | Bearer token, 32 random bytes as 64 lowercase hex characters |
| `ETHOS_CLIENT_HMAC_KEY` | Separate key in the same format for HMAC-SHA256 |

The function relies on the [Vercel edge's request headers](https://vercel.com/docs/headers/request-headers)
for a single `x-vercel-forwarded-for` IP. It forwards only the server-generated
Bearer token and `X-Ethos-Client` HMAC for authentication and per-client limiting.
A missing or invalid source IP or server configuration returns 503. Verify
the trusted ingress again if a proxy is added in front of DevHub. The Ethos
backend owns global and per-client rate limits, the single inference slot and
actual model cancellation. Request text, results and identity headers stay out
of logs. `Server-Timing: ethos-upstream` measures the round trip from DevHub to
Ethos. Actual inference count and duration require backend evidence.

```sh
npm run build --workspace=devhub-frontend
npm run test --workspace=devhub-frontend
npm run test:ethos --workspace=devhub-frontend
```

The unit tests inject an upstream fixture. With the upstream unconfigured,
a valid same-origin POST reaches the 503 configuration check after body
validation. Malformed JSON returns 400 and an oversized body returns 413.
The browser flow checks the local route and supplies synthetic responses for
successful rewrites. Set `DEVHUB_ETHOS_CAPTURE_DIR` to save desktop/mobile
captures. The release check uses the deployed DevHub route and synthetic inputs
against the real model, including the two Korean rename cases, with backend
inference counts and durations. Verify cancellation and slot reuse there.

Coordinate the merge before it triggers Git-linked production builds.
Check the `devhub-frontend` project and its current production alias, then
stage a production-target build of the reviewed commit without assigning
domains. Verify the staged route and promote that project only. Keep the
previous deployment ID for a [DevHub-only rollback](https://vercel.com/docs/cli/rollback).

## Separate Vercel project

Set the Devhub project's Root Directory to `apps/devhub` in
`yw7148/youngwon-frontend`, select the Vite framework preset and Node.js 24.x,
and enable **Include source files outside of the Root Directory**. Use the
root `package-lock.json` with npm Workspaces. The build command is
`npm run build`, run from the app root, and the output directory is `dist`.
`vercel.ts` serves the administrator entry point at `/admin`, `/workspace`
and `/auth/callback` with `private, no-store` and `noindex` headers. The public
home uses a separate HTML entry point.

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
sessionStorage. **공통 로그아웃** clears DevHub tokens and sends a credentialed
`POST /session/logout` to Auth Server 0.0.8. DevHub confirms central logout after
`204` and offers a retry if the result is unconfirmed. Previously issued
credentials in other apps remain usable until they expire (up to five minutes).
The Google account session is separate. **다른 Google 계정으로 로그인** sends `prompt=select_account` to the
Auth Server. The Auth Server must forward it to Google for the DevHub client,
including when the user already has an Auth Server session. Ordinary login can
reuse that session. The shared monorepo
`@youngwon/auth-client/server` is for Next.js confidential clients and encrypted
server-side cookies; this SPA uses `oidc-client-ts` with a public client.
Backend and identity-provider secrets must stay out of Vite variables.

Before production cutover, the Auth Server must register the client and allow the
required browser CORS origins. The Gateway must enable Devhub routing, CORS,
audience and owner authorization, and restricted private API connectivity. Use a
separately registered callback and origin for a preview that exercises real OIDC.
DNS and the existing production deployment are managed as separate rollout steps.
The Portfolio Vercel project continues to use `apps/portfolio`.

## iPhone 홈 화면에 추가

1. iPhone Safari에서 `https://devhub.youngwon.me/admin`을 엽니다.
2. 공유 메뉴에서 **홈 화면에 추가**를 탭합니다. **웹 앱으로 열기**가 표시되면 켠 상태로 추가합니다.
3. 홈 화면의 **DevHub** 아이콘으로 열고 관리자 Google 계정으로 로그인합니다.
4. 작업대 상단의 **결정 대기 안건**에서 동료 의견을 읽습니다. **보류**로 이유를 남기거나
   **작업 시작**으로 Hermes에게 지시를 보냅니다. 저장한 기록은 해당 스크럼에서 다시 열 수 있습니다.

관리자 웹 앱은 온라인에서 동작합니다. 토큰이 만료되기 전에는 숨은 프레임에서 재인가해 읽던 스크럼을
유지합니다. 토큰이 없거나 만료 또는 거부되면 보호 API를 호출하기 전에 현재 탭에서 `prompt=none`으로
한 번 복구를 시도합니다. 같은 탭에 저장된 스크럼 위치는 같은 계정의 관리자 권한을 확인한 뒤 복원합니다.
인증 서버 세션이 끝났다면 다시 로그인합니다. 서비스 워커와 오프라인 캐시는 사용하지 않습니다.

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
The browser loads this module only after a successful owner authorization and
revokes the temporary module URL. On startup and while the workroom is open, it
attempts one PKCE reauthorization with `prompt=none` at a time. The Auth Server must return an
OIDC error to the registered callback when interaction is required. Every new
access token must belong to the same subject and pass Gateway authorization. If
the hidden frame cannot return, the top-level fallback carries the subject and
Scrum reading position in the one-time OIDC state. It restores the position after both
checks pass. Auth failures or logout clear the workroom, and failed submissions
require another user action. Tokens, unsaved drafts and task responses are kept
out of browser storage. The browser stores whether the user explicitly logged out,
and sessionStorage keeps the subject and reading position for the current tab.
The composer's mode, participants and classification preferences are stored locally.
Saved tasks, notes and publications persist on the server.

The Gateway must enforce owner authorization on **all** private endpoints,
including summary, and return no-store responses. The frontend gate is not a
replacement for Gateway/API authorization. Configure the same trusted Gateway
origin for the server function and browser; never put secrets in Vite variables.
The Vite development server implements the same gate locally and denies direct
serving of private sources and artifacts. Restart it after changing private UI.

### Updating the REST bindings

The app sends its REST requests through bindings generated from the independent
DevHub contract and the SDK's generated declarations. The generator selects the
operations and fields already used by this frontend. Administrator bindings
are in the protected module. The authorization probes share only the task-read
method and path. The default install, public CI, forks, and Vercel build use the
checked-in projection without registry credentials.

In a trusted environment, verify the SDK artifact against its release SHA-256
and install it in a temporary directory with lifecycle scripts disabled. Use
the matching contract YAML and the installed package's `dist/paths.d.ts`.
Set the following paths to the local verified inputs before running these commands
from the repo root.

```sh
node apps/devhub/scripts/project-rest-contract.mjs "$DEVHUB_CONTRACT" "$DEVHUB_SDK_DIR/dist/paths.d.ts"
node apps/devhub/scripts/project-rest-contract.mjs "$DEVHUB_CONTRACT" "$DEVHUB_SDK_DIR/dist/paths.d.ts" --check
node apps/devhub/scripts/compare-rest-sdk.mjs "$DEVHUB_SDK_DIR" --live-public
```

The comparison uses synthetic administrator requests and checks the production
public read by status and response shape. Keep the YAML, SDK package and
registry configuration in the trusted environment.

Run `npm run test --workspace=devhub-frontend` after building to check the
authorization gate and public output. Verify public home, direct SPA routes,
OIDC callback, ordinary account denial, authenticated task list, task submissions,
polling, token expiry and logout before rollout. Real OIDC preview login still
requires an explicitly registered preview callback and Gateway CORS origin.

### Synthetic browser verification

Run the CI browser flow locally with Node 24:

```sh
npx playwright install chromium webkit
npm run build
npm run test:browser --workspace=devhub-frontend
npm run test:pwa --workspace=devhub-frontend
```

The script launches an isolated, synthetic loopback API and Vite server with a
fixture-only owner key. It tests login, opening an actual task response,
follow-up and new task submission, polling, private note creation/search/edit/
delete, categorization and manual overrides, explicit execution, IME, preview
before publication, explicit publish/edit/unpublish for tasks and notes,
anonymous isolation, and reload/re-login persistence. It also covers visibility-based
read acknowledgment, retry, synchronization across browser contexts, keyboard,
mobile touch and dark mode. CI uses the contract fixture; to test the real
backend implementation locally, build the coordinated DevHub backend and set
`DEVHUB_BACKEND_DIR` to its `backend` directory. The script will start it with
a fresh temporary SQLite database and synthetic Hermes server, never an existing
DB or real account.

The PWA test uses a 320px WebKit viewport, a built Portfolio app and a loopback
OIDC issuer. It covers PKCE with all three clients, role denial, cancellation and
account switching, recovery after reload, new tab and a fresh browser with the
fixture's durable cookie, local cookie expiry, and common sign-out with retry
after a failed response. It also exercises DevHub install metadata, private
content gating, background and top-level renewal, Scrum scroll restoration and
protection against replaying a failed change request.
Native Home Screen installation and the production Google login still need an
iPhone smoke test.

Optional `DEVHUB_CAPTURE_DIR` writes **synthetic-only** desktop/mobile captures
and public projection previews; `DEVHUB_CHROME` can specify an installed Chrome.
Do not capture or publish operational conversations. The test uses the
development-only key gate; actual OIDC rollout remains a separate smoke check.
