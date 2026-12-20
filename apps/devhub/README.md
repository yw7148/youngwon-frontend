# Devhub

DevHub shows owner-published notes and experiments on its public home. Its
administrator workroom is gated. The API and its deployment remain in the [Devhub backend repository](https://github.com/yw7148/devhub).

The public home, labs, and administrator entry share the
[Youngwon navigation and design tokens](../../packages/site-dock/README.md).
See the [route inventory](../../DESIGN.md) for the Portfolio and DevHub screens.

## Source and API contract

The UI was imported from [devhub@a44bf69](https://github.com/yw7148/devhub/tree/a44bf690fe233cb0237646eb260580ac7d96e5fe/frontend).
The independent DevHub OpenAPI contract and the official SDK's generated
declarations are the inputs for the frontend REST bindings. The generator checks
both inputs and projects only the operations and fields on the frontend allowlist.
Builds use the checked-in bindings. In a trusted environment, the comparison
script verifies all 21 frontend REST operations against the official SDK.
See [Updating the REST bindings](#updating-the-rest-bindings) for the workflow.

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

Open `http://localhost:5173/` for the public workroom or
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
24-code-point keyword and 180-UTF-16-unit input. It sends one request to
`POST https://devhub-api.youngwon.me/api/devhub/lab/ethos/rewrite`, refuses
redirects, and validates the JSON result within 1 KiB. The Gateway forwards
to the existing DevHub backend at `POST /internal/ethos/rewrite` with its own
internal service credential. All responses have `Cache-Control: no-store`.
Public upstream errors 400, 408, 413, 415, 422, 429, 503 and 504 retain their
status. For 429 and 503 the function also passes through a numeric
`Retry-After` of up to 3,600 seconds. Service credential failures return a
generic 502. DevHub returns 503 without queueing when its inference slot is
busy. The model, Gateway, Vercel upstream call and browser deadlines are
25, 28, 31 and 35 seconds respectively. Cancellation
propagates through the function's per-route Vercel cancellation setting and
outbound request signal.

Configure the function separately in each intended environment.

| Server variable | Purpose |
| --- | --- |
| `ETHOS_REWRITE_URL` | Exact string `https://devhub-api.youngwon.me/api/devhub/lab/ethos/rewrite` |
| `ETHOS_SERVICE_TOKEN` | Gateway bearer credential, 32 random bytes as 64 lowercase hex characters |
| `ETHOS_CLIENT_HMAC_KEY` | Separate key in the same format for HMAC-SHA256 |

The function relies on the [Vercel edge's request headers](https://vercel.com/docs/headers/request-headers)
for a single `x-vercel-forwarded-for` IP. It constructs a new request with
JSON headers, `no-store`, the Gateway bearer token and an `X-Ethos-Client`
HMAC for per-client limiting.
A missing or invalid source IP or server configuration returns 503. Verify
the trusted ingress again if a proxy is added in front of DevHub. The Ethos
backend owns global and per-client rate limits, the single inference slot and
actual model cancellation. Request text, results and identity headers stay out
of logs. `Server-Timing: ethos-upstream` measures the round trip from Vercel
through the Gateway. Actual inference count and duration require backend evidence.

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

The public homepage displays the owner's published notes from the anonymous
`GET /api/public/notes` projection. When the list is empty, the laboratory
follows the introduction directly. A request failure gets its own status message.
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

The comparison covers all 21 operations against the official SDK. It uses
synthetic administrator requests and checks the production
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

For the public homepage alone, run `node apps/devhub/scripts/browser-public-home.mjs`
after the DevHub build. It intercepts the anonymous API with synthetic data
and optionally writes desktop and mobile screenshots to `DEVHUB_CAPTURE_DIR`.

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

## 서버 지도에서 새 설계 시작하기

서비스나 프로젝트 이름을 누르면 개요와 요청 목록이 함께 열립니다. 옆 화살표는 목록만 열고 닫습니다.
요청을 고르면 다이어그램이 보일 때 설명 경로가 한 번 재생됩니다. 동작 줄이기를 사용하면 전체 경로를 바로 표시합니다.
완료 후에는 **다시 보기**로 재생하거나 재생 옵션에서 단계와 속도를 선택할 수 있습니다.
실제 공개 API 요청은 **실측 보내기**를 눌러야 전송됩니다.

`/lab/server-map`의 **API 계약 체험**은 공개 메모 응답을 축소한 합성 예시입니다.
필수 필드 제거와 선택 필드 추가를 적용해 기존 소비자 호환성, TypeScript 차이와
JSON 응답을 확인하고 초기화할 수 있습니다. 체험의 계산은 브라우저 안에서
수행하며 API 호출이나 SDK 다운로드가 필요 없습니다.

`/lab/server-map`에서 **Recast**를 열면 현재 지도 선택이
복사 범위의 기본값이 됩니다. 범위와 실행 환경을 고른 뒤 프롬프트를 복사하고
공개 MCP를 등록하세요. 접속할 수 없으면 **Markdown 가져가기**를 열어 공개 근거,
흐름, 설계 근거, 검증 기준과 환경별 제안을 전달할 수 있습니다.
범위와 백엔드 이름은 열린 대화상자에서만 유지됩니다.

MCP 주소는 현재 페이지 출처의 `/api/server-map-mcp`입니다. 배포 후 운영
주소는 `https://devhub.youngwon.me/api/server-map-mcp`입니다. 로컬은
`npm run dev:devhub`의 URL을, 프리뷰에서는 해당 배포 URL을 사용합니다.
보호된 프리뷰는 MCP 클라이언트에도 접근 권한이 필요합니다. 브라우저
로그인은 클라이언트에 전달되지 않으므로 접속할 수 없으면 Markdown
전체를 AI 대화에 붙여 넣으세요.

```sh
claude mcp add --transport http devhub-server-map http://127.0.0.1:5173/api/server-map-mcp
```

공개 카탈로그의 다섯 읽기 도구만 제공하며 앱의 로그인, 실측 중계, 보호
데이터를 사용하지 않습니다. 공식 TypeScript 서버 SDK 2.5.0으로
[2026-07-28 Streamable HTTP](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http)의
`server/discover` 및 요청별 버전과 2025-11-25 및 2025-06-18 초기화 방식을
지원합니다. 구형 Streamable HTTP의 SSE는 단일 POST 응답으로 끝나며,
초기화 이후 각 호출에 협상된 버전 헤더가 필요합니다. 2025-03-26 리비전,
JSON-RPC 배치, 서버 세션 및 구형 GET SSE 엔드포인트는 비활성화합니다.
공식 SDK의 자세한 호환성은 [버전 안내](https://ts.sdk.modelcontextprotocol.io/v2/protocol-versions)를 참고하세요.

동일한 DevHub [Vercel Node.js 함수](https://vercel.com/docs/functions/runtimes/node-js)에서
별도 서비스 없이 동작합니다. JSON POST당 입력 8 KiB, 도구 결과 32 KiB,
본문 읽기 2.5초, 실행 5초로 제한합니다. 인스턴스당 동시 요청 8개,
분당 요청 120개, Vercel이 전달한 IP당 분당 30개를 적용합니다.
브라우저는 허용된 동일 출처를 사용하며, 네이티브 클라이언트는 Origin 없이
연결할 수 있습니다. 요청 내용과 자격 증명을 앱 로그에 쓰지 않습니다.
인스턴스 제한은 재시작과 수평 확장 사이에 공유되지 않으며 호출이
플랫폼 한도를 소모할 수 있습니다. [Hobby 요금제 한도](https://vercel.com/docs/plans/hobby)와
[Hobby WAF의 프로젝트당 속도 제한 규칙 한 개](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)를
운영 공개 검토 때 함께 확인하세요. 이 변경은 프리뷰 보호와 방화벽 설정을
유지합니다.

표준 CI의 지도 회귀는 Node 24 배포 함수 검사를 먼저 실행합니다. 함수만
검사하려면 다음 명령을 사용할 수 있습니다.

```sh
npm run test:server-map-function --workspace=devhub-frontend
npm run test:server-map-function --workspace=devhub-frontend -- /path/to/output/functions/api/server-map-mcp.func
```

첫 명령은 커밋된 HEAD를 임시 디렉터리에 추출한 뒤 Vercel CLI 68.9.0으로
standalone 결과물을 생성합니다. 기존 프로젝트 로그인이나 환경 변수를
사용하지 않습니다. 두 번째 명령은 기존 산출물을 검사합니다. 둘 다 .func
파일을 소스 트리 밖에 복사해 실제 Node 엔트리를 로드하고, 공식 SDK로
루프백에서 세 지원 버전의 발견 또는 초기화, 도구 목록과 다섯 도구
호출을 확인합니다. 별도 설치한 공식 SDK 1.32.2도 실행하려면 해당 설치
디렉터리를 `DEVHUB_MAP_LEGACY_SDK_ROOT`로 지정하세요.

## Serendipity experiment

Open `/lab/serendipity` from the public laboratory. The approved general
vocabulary contains 2,822 distinct terms in 82 categories. A separate group
links to experiments already listed on the public homepage. The browser shelf
stores only the chosen keywords, their public source links and generated idea.
The first card and shuffles with no pinned words draw from the bundled library
without replacement until the current cycle is exhausted. The browser stores
progress by keyword combination, so a reload or later visit can continue the
cycle. Recent terms, categories, and scene vocabulary influence the order.
Opening a prepared card from the shelf or through direct selection counts it once
in the current cycle. Web Locks coordinate first draws and shuffles across tabs
that share local storage. Where locks or shared storage are unavailable, a
tab keeps its own progress in session storage or memory.
Feed refreshes update suggestions and keep the selected card and its source
links intact. Readers can open source details for the original links and feed
timestamps. Supplementary terms from the library also appear in keyword search.
A shuffle with pinned words or a sticker replacement can
request an idea if the combination is new. Undo, browser history and shelf
restoration reuse the card associated with that selection.

The same-origin `GET /api/serendipity-trends` runs as a Vercel function or
Vite middleware. It extracts keywords from GitHub Trending and the GeekNews
Atom feed. Each server instance revalidates each source after 30 minutes of
elapsed time on the next request, retries failures after two minutes, and keeps
that instance's last successful result. The frontend refreshes while the tab is
visible and displays each source's last successful retrieval time. If neither
source has data, general words and the public work links remain available.

Production and preview builds default to exploring prepared and saved cards.
They continue to offer both feeds, keyword selection and conversation prompts.
Selecting a combination without a prepared or locally available idea displays
the current generation availability. The default build sends zero generation
requests. Set the public build flag
`VITE_DEVHUB_SERENDIPITY_GENERATION_ENABLED=true` only after the Gateway, DevHub
and the approved provider are ready. Development builds default to enabling
generation with a loopback Gateway.

When enabled, idea generation uses the public DevHub Gateway
`POST /api/devhub/lab/serendipity/ideas` with JSON `{"keywords":["부동산","철새","나침반"]}`
and receives `title`, `description` and `model` on success. This request
includes the service's anonymous cookie. Gateway issues and validates the
host-only HttpOnly, SameSite=Strict cookie and handles the exact allowed
frontend Origin with credentialed CORS. Prepared cards and the browser's
saved and cached results remain available while a generation is limited.
The library and saved cards retain their original provenance internally. Cards
display the keywords and the idea, with source links available in details.
When a first explicit selection reaches the server during a limit, DevHub can
still return a server cache hit. A 428 asks the visitor to continue manually
so the Gateway can confirm its cookie. A Gateway without the public route,
or DevHub's fixed `serendipity_disabled` response, keeps browsing available
and displays the unavailable state without a sign-in or retry prompt.
A 429 uses the exposed `Retry-After`
to display the deadline in Korean time and a countdown. Subsequent retries
require a user action.

`VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN` is a public build-time override for
this experiment. The fallback order is `VITE_DEVHUB_API_ORIGIN` and then the
default Gateway origin. For a coordinated local run, use
`VITE_DEVHUB_SERENDIPITY_GATEWAY_ORIGIN=http://localhost:18780 npm run dev:devhub -- --host localhost`
with a Gateway that allows `http://localhost:5173`. Both local URLs use
`localhost` so the browser treats them as the same site. In the Vercel frontend
project, set the experiment override for each applicable build environment.
Production and Preview each need an HTTPS frontend origin allowed by their
Gateway, and the frontend and Gateway must share a site with the Strict cookie.
Use a dedicated same-site preview domain to verify anonymous generation.

### Refresh the prepared library locally

Start DevHub in its approved `local-qwen` mode, then run the commands below
from the repository root. Use separate local files for the plan, candidate
and review. The plan is an array of three-term arrays. Use strings for
general terms and objects such as `{"feed":"github","label":"영상 편집"}` for a
term from a current feed. The command reads both feeds and records the original
title, URL and retrieval timestamp for each selected feed term.

```sh
node apps/devhub/scripts/prepare-serendipity.mjs collect --plan "$plan" --candidate "$candidate" --max-requests 16
shasum -a 256 "$candidate"
node apps/devhub/scripts/prepare-serendipity.mjs apply --review "$review"
node apps/devhub/scripts/prepare-serendipity.mjs verify
node apps/devhub/scripts/prepare-serendipity.mjs export-keywords --output "$keyword_review"
```

Collection sends sequential anonymous requests to
`http://127.0.0.1:18781/internal/serendipity/prepare` with the CLI header
`X-Devhub-Serendipity-Prepare: local-qwen`. Browser generation continues
through its public Gateway route. The command limits each run to at most 16
attempts and five starts per 61 seconds. Coordinate separate runs within the
shared server limit. A rate-limit response ends collection and records
`Retry-After`. Failed or interrupted batches leave the installed library
available for the next complete review.

The review JSON contains `candidate` (the path relative to the review file),
`candidateDigest` (the SHA-256 of the exact bytes reviewed), and `accept`
(one-based rows approved for the role of each keyword and the user's action).
Apply verifies the candidate digest, the library digest recorded at collection,
and strictly newer generation and source timestamps while holding the
publication lock. It also checks both feeds, variety, duplicates and age before
atomically replacing the library. Reapplying identical content is idempotent.
An interrupted writer can leave a `.lock` file. Verify the writer has exited
before removing its lock and retrying publication.

The keyword export creates a separate review file with `version: 1` and
`keywords`. It contains the approved general vocabulary, public work terms
and keywords from the current reviewed library. A file with either feed snapshot older than 24 hours
cannot be exported. A browser feed refresh updates suggestions only. For a
server list refresh, collect and review both new feed samples, apply the library,
and export to a fresh path. The operator reviews the UTF-8 list before
designating its absolute path as `SERENDIPITY_OPENAI_KEYWORDS_FILE` and restarting
the server within the approved operating procedure. If the server list can
no longer be reviewed against current sources, disable the dedicated external
model until a fresh list is approved. The static cards display the recorded
source date and identify copy edited after model generation.

For the operator's feed review, capture `GET /api/serendipity-trends` from the
local frontend. Record each feed's status and retrieval time. For a fresh feed,
compare each entry's `keyword` normalized to NFC and lowercase with the exported
`keywords` array. Save the matches and the remaining terms separately by feed.
The remaining terms stay outside the approved file until a later preparation
and review explicitly approves their public source and use. A stale or
unavailable feed remains pending until a fresh read succeeds.

Run `npm run test:serendipity --workspace=devhub-frontend` for the browser
regression covering an unavailable feed, rapid shuffles, a late reply, 429
and 503 recovery, browser history and restoring a saved idea.
Run `npm run test:serendipity-release --workspace=devhub-frontend` for the
production-build checks on desktop Chromium and mobile WebKit, including
generation disabled by default and an explicitly enabled but unavailable API.
