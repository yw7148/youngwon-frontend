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
The public bundle includes the anonymous home, the login gate, and the separate AI product-discovery service described below; it does not include the administrator workroom.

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

## AI 제품 가설 발견 — 사용자에게 뭘 제공할까?

The home card and navigation link open `/user-promise`. The public service is
independent of the administrator workroom: it uses same-origin
`GET /api/user-promise` (configuration status) and `POST /api/user-promise` (a
bounded interview turn), not the Gateway, Hermes, task API, administrator token
or any existing application's key. Vite and the Vercel Node function share the
same server implementation. The data contract is
`{turns: [{answer, question}], edits: {audience?, context?, change?, criterion?}}`;
the last question is empty for a new turn. On success the server returns
`{question, draft, remaining}`: four fields with `value`, exact user
`evidence` quotes, and `assumption`. Invalid/non-verbatim output is rejected.
The browser labels even evidence-backed summaries as AI drafts, maintains
direct edits across turns, and asks the user to decide the final values.
No tools or persistent provider response IDs are used.

With no configuration, only the explicit model-unconfigured state is shown;
the service does not substitute generated or fixed mock answers. A request
failure preserves the input and current draft so the same answer can be retried.

### Protected Vercel Preview (OIDC)

For a deliberately protected PR preview, set only the non-secret variable
`DEVHUB_PROMISE_GATEWAY_PREVIEW_MODEL=meta/muse-ember-1.1` in the DevHub
project's Preview environment **for that Git branch**. Redeploy the PR
preview and use its normal Vercel Authentication. This is an independent
preview-only switch: it requires Vercel's Preview runtime and the project's
per-invocation `x-vercel-oidc-token`, never pulls a local token or uses an
API key, and does not fall back to the direct provider. Keep it unset in
other environments. Do not use it for an unprotected deployment.

The request uses [Gateway OIDC](https://vercel.com/docs/ai-gateway/authentication-and-byok/oidc)
and [OpenResponses](https://vercel.com/docs/ai-gateway/sdks-and-apis/openresponses)
with the same schema and evidence validation. It pins the Meta provider and
model, supplies no fallback models or tools, and selects minimal reasoning
and at most 1,600 output tokens. The
[public model endpoint catalog](https://ai-gateway.vercel.sh/v1/models/meta/muse-ember-1.1/endpoints)
must confirm zero text input/output/reasoning/cache-read rates and structured
outputs before each model invocation; if this check fails, no model is called.
Web search is billable and is not enabled. Model availability and account
restrictions still apply. Never change billing or account settings merely to
make a smoke test pass.

### Enable the direct OpenAI model (separate public rollout)

Use a dedicated, authorized OpenAI project key, with provider access to a
[Responses API model supporting strict Structured Outputs](https://developers.openai.com/api/reference/resources/responses/methods/create).
Set **server-only** variables in `apps/devhub/.env.local` for local testing or the
existing DevHub Vercel project's environment settings for deployment:

| Variable | Purpose |
| --- | --- |
| `DEVHUB_PROMISE_OPENAI_KEY` | Dedicated API key for this feature, not another application's key |
| `DEVHUB_PROMISE_MODEL` | Exact provider model ID supporting the Responses API and strict JSON schema |
| `DEVHUB_PROMISE_AI_ENABLED` | Set to `true` only after approving the following activation prerequisites |

For a local authorized smoke test, restart `npm run dev:devhub` after setting
these values. For a public deployment, **before enabling** configure
platform-side rate limiting for POST `/api/user-promise` (for example a Vercel
Firewall rule), a dedicated provider/API key quota/spend control and monitoring,
and verify that the deployment's route goes to the server function. The
same-origin check only limits browser cross-origin requests; it is not an
authentication or distributed quota mechanism. The endpoint is anonymous
when enabled. The request body, individual answers, number of turns and output
tokens are bounded; model calls have a 40-second deadline. Leave the enable
switch off until abuse/cost controls are in place. No new paid service,
provider credentials, WAF changes or production promotion are included.

The conversation and edits go to the provider on each request, with
`store: false` (provider data handling policies still apply). Application logs
omit content, raw provider errors and secrets. The browser stores each confirmed
four-field snapshot and initial idea independently in versioned localStorage.
There is no account, server-side conversation database or cross-device sync.
Unconfirmed conversations are in memory and clear on reload; deleting browser
data removes confirmed records. New conversations never overwrite existing
confirmed snapshots, and failed storage writes leave the draft editable.

### Verification

```sh
npm run build --workspace=devhub-frontend
npm run test --workspace=devhub-frontend
npm run dev:devhub
```

1. Open `http://localhost:5173/`, click the new AI service card and confirm
   the direct `/user-promise` URL also loads. Without configuration the status
   must say “AI 모델 미설정” and sending must be disabled.
2. In an authorized, configured environment, enter “혼자 일하는 사람이 오늘 할 일을 쉽게 정하도록 돕기.”
   Answer the AI's actual question with specifics (e.g. “여러 고객 일을 혼자 맡는
   프리랜서, 마감이 겹치는 월요일”). Verify relevant fields/evidence change.
   Try a second conversation with a different audience/context and verify the
   model changes the draft and question in response. Check any assumptions are
   separate from quoted user text. The exact model output is not predetermined.
3. Edit a field, send another answer and confirm the direct edit is retained.
   Review/fill all four fields, click “이 약속 확정하고 저장하기”, refresh and
   reopen the record from “확정한 약속”. Start a new conversation and verify
   the first record retains the edited value.
4. Simulate provider failure in the isolated test or browser network tool
   (HTTP 502 for POST, keeping GET successful). Check the answer stays in the
   composer, error is visible and retry does not duplicate a successful turn.
5. Check a narrow viewport and administrator route regression. The automated
   server tests use a test-only injected provider, not live AI or any API key.

For a repeatable **mocked browser regression** (no credentials or live model
calls), start the unconfigured Vite server as above. Install Playwright into
a temporary directory and point the optional script at it and an installed
Chromium-compatible browser (macOS Chrome example):

```sh
tmp=$(mktemp -d)
npm install --prefix "$tmp" --no-save playwright
PLAYWRIGHT_MODULE="$tmp/node_modules/playwright/index.mjs" \
CHROME_PATH="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
SCREENSHOT_DIR="$tmp/screenshots" node apps/devhub/scripts/verify-user-promise.mjs
```

The script checks the real unconfigured status first, then intercepts only
the model API inside its isolated browser session. Differentiated responses,
error/retry, editable fields, confirmation and reopening, independent
conversations, and narrow-screen layout are checked. These fixtures are
not evidence of live model behavior and are never shipped as app responses.
