# Youngwon Tech Blog

백엔드 시스템을 설계하고 운영하면서 어떤 기준을 세웠고 어떻게 검증했는지 기록하는 기술 블로그입니다. Markdown 원고는 별도 저장소에서 관리하고, 이 Astro 사이트에서 글 목록과 본문을 발행합니다.

[블로그](https://blog.youngwon.me/) · [RSS](https://blog.youngwon.me/rss.xml) · [Markdown 원고](https://github.com/yw7148/blog.youngwon.me-content)

홈에서는 글을 최신순으로 보고, 공개 원고의 태그를 바탕으로 멱등성, 결제, 마이그레이션, 트랜잭션, 랭킹을 골라 읽을 수 있습니다. 이전 목록 주소 `/posts`와 `/posts/`는 홈으로 영구 이동(308)합니다.

## 로컬 실행

Node.js 24로 모노레포 루트에서 실행합니다. 의존성은 루트의 `package-lock.json`으로 관리합니다.

```sh
npm ci
npm run dev:blog
```

[블로그 홈](http://127.0.0.1:4321/)과 [결제 마이그레이션 글](http://127.0.0.1:4321/posts/payment-migration/)은 공개 원고를 읽습니다. GitHub에 연결할 수 있어야 합니다. Vercel용 서버 빌드에는 Astro의 정적 미리보기 대신 개발 서버를 사용합니다.

```sh
npm run lint
npm run check --workspace=blog-frontend
npm test --workspace=blog-frontend
npm run build --workspace=blog-frontend
(cd apps/blog && node scripts/retain-legacy-assets.mjs)
npm run test:browser --workspace=blog-frontend
```

마지막 명령은 로컬 개발 서버와 Playwright Chromium이 필요합니다. 데스크톱과 모바일에서 밝고 어두운 테마로 메뉴의 키보드 조작, 필터와 방문 기록, 행의 대표 이미지와 실패 상태, 이전 목록 주소의 이동, 목차, 코드 복사, 표, RSS와 공유 정보를 확인합니다. 댓글과 지표 요청은 브라우저에서 가로채므로 Redis에 기록하지 않습니다. GitHub와 이미지 CDN에 의존하는 이 검사는 로컬에서 실행합니다.

<details>
<summary>환경 변수와 문제 해결</summary>

[환경 변수 예시](.env.example)를 `apps/blog/.env`로 복사해 필요한 값만 설정합니다.

- **원고가 표시되지 않을 때** `CONTENT_REPOSITORY`(`owner/repository`)와 `CONTENT_REF`를 확인합니다. 기본값은 `yw7148/blog.youngwon.me-content`와 `main`입니다. GitHub API 호출 한도에 걸리면 읽기 전용 토큰을 `GITHUB_TOKEN`에 설정합니다.
- **조회수·좋아요·댓글이 필요할 때** `UPSTASH_REDIS_REST_URL`과 `UPSTASH_REDIS_REST_TOKEN`을 함께 설정합니다. 댓글 작성에는 `COMMENT_HMAC_SECRET`도 필요하며 32바이트 이상의 무작위 값을 권장합니다.
- **선택 기능을 켤 때** Cloudflare Web Analytics에는 `PUBLIC_CLOUDFLARE_WEB_ANALYTICS_TOKEN`을 사용합니다. 상단 작업실 링크는 항상 표시합니다. 하단에도 DevHub 링크를 추가하려면 `PUBLIC_DEVHUB_ENABLED=true`를 설정합니다.

GitHub 토큰, Redis 자격 증명, 댓글 비밀값은 서버 전용입니다. `PUBLIC_` 접두사는 브라우저에 공개되는 변수에만 사용하고 `.env`는 커밋에서 제외합니다.

</details>

## 글 발행

[원고 템플릿](https://github.com/yw7148/blog.youngwon.me-content/blob/main/templates/post.md)을 복사해 원고 저장소에 `posts/my-post.md`를 만듭니다. `title`, `description`, `publishedAt`을 채우고 발행할 때 `draft: false`로 설정합니다. Astro Live Content Collections가 요청 시 원고 저장소의 `main`을 읽어 `/posts/my-post/`에 글을 제공합니다.

원고가 `main`에 반영되면 Vercel CDN의 캐시 갱신을 거쳐 사이트 재배포 없이 공개됩니다. CDN 캐시는 60초 동안 유효하며 재검증 중 이전 응답이 표시될 수 있습니다. `draft: true`인 글은 사이트의 목록, 본문, RSS에서 제외됩니다.

- [Frontmatter 스키마](https://github.com/yw7148/blog.youngwon.me-content/blob/main/SCHEMA.md)에서 날짜, 태그, 외부 원문 URL 등 지원 항목을 확인합니다.
- [공개 이미지 발행](https://github.com/yw7148/blog.youngwon.me-content#공개-정적-미디어-자동-발행)은 원고 저장소에서 검증한 이미지를 OCI CDN에 올리는 흐름입니다.

<details>
<summary>본문과 공유 이미지</summary>

- 본문에 `용어[^term]`을 쓰고 아래에 `[^term]: 용어 설명`을 작성하면 각주가 연결됩니다. 각주는 마우스, 키보드, 터치로 열 수 있으며 글 끝에서도 읽을 수 있습니다.
- 공유 카드는 `ogImage`, 본문의 첫 사용 가능한 인라인 Markdown 이미지, 기본 이미지 순으로 선택합니다. 홈 목록에는 글별 대표 이미지가 있을 때 행의 오른쪽 배경에 표시합니다. `ogImage`에는 공개 HTTP(S) URL 또는 사이트의 루트 상대 경로를 쓰고 `ogImageAlt`로 이미지를 설명할 수 있습니다. 새 공유 이미지는 1200×630 래스터 이미지를 권장합니다.
- 원본 글의 canonical URL은 자체 블로그 주소입니다. `canonicalUrl`에 외부 원문을 지정한 글은 사이트맵에서 제외됩니다. `updatedAt`은 본문을 실질적으로 수정한 날짜로, 발행일과 같거나 이후여야 합니다.

</details>

## 코드 탐색

- [공통 메뉴 스타일과 서체](../../packages/site-dock/README.md)를 [Astro 헤더](src/components/SiteHeader.astro)와 [전역 스타일](src/styles/global.css)에서 사용합니다. [화면별 디자인](../../DESIGN.md#블로그)에서 반응형 동작을 확인할 수 있습니다.
- [`src/live.config.ts`](src/live.config.ts)와 [GitHub 로더](src/lib/github-posts-loader.ts)에서 원고 검증과 Markdown 조회·렌더링을 담당합니다.
- [`src/pages/`](src/pages/)에 홈의 글 목록과 필터, 글 본문, 태그, RSS, 사이트맵, 댓글·조회수 API가 있습니다.

<details>
<summary>배포와 운영</summary>

[`vercel.json`](vercel.json)은 `npm run build` 후 이전 정적 파일의 호환 경로를 추가합니다. Vercel은 앱의 JS·CSS·폰트·아이콘과 기본 공유 이미지를 제공하고, 게시글 이미지는 OCI CDN에서 제공합니다. 기존 공유 경로 `/og-default.png`는 새 기본 공유 이미지로 리디렉션합니다.

- **도메인** [`astro.config.mjs`](astro.config.mjs)와 [`src/lib/site.ts`](src/lib/site.ts)는 모두 `https://blog.youngwon.me`를 사용합니다.
- **검색 노출** Search Console에 [사이트맵](https://blog.youngwon.me/sitemap.xml)을 제출하고 [`robots.txt`](https://blog.youngwon.me/robots.txt), 대표 글의 canonical URL과 모바일 표시를 확인합니다.
- **Redis 전환** `BLOG_REDIS_REST_URL`과 `BLOG_REDIS_REST_TOKEN`을 함께 설정하면 기존 `UPSTASH_REDIS_REST_*` 쌍보다 우선합니다. 롤백을 위해 기존 값을 보존합니다. 전환 뒤 `GET /api/posts/<slug>/metrics`와 `GET /api/posts/<slug>/comments`로 집계값과 댓글을 읽을 수 있습니다.

</details>

<details>
<summary>댓글 데이터와 관리</summary>

조회수와 좋아요는 브라우저의 익명 식별자를 기준으로 글마다 한국 날짜 기준 하루 한 번씩 집계합니다. 댓글은 일반 텍스트로 표시합니다. 작성 빈도는 HMAC 처리한 식별자로 분당 한 번 제한하며 원본 IP는 Redis에 저장하지 않습니다. `COMMENT_HMAC_SECRET`을 교체하면 빈도 제한 식별자가 바뀝니다.

댓글 본문과 목록에는 TTL이 없습니다. 댓글을 보존하려면 Upstash의 eviction을 끕니다. `ZRANGE blog:post:<slug>:comments 0 -1 REV`와 `GET blog:comment:<comment-id>`로 삭제할 댓글을 확인하고 목록과 본문에서 함께 제거합니다.

```redis
ZREM blog:post:<slug>:comments <comment-id>
DEL blog:comment:<comment-id>
```

</details>

## 배포 전환과 복구

[원본 앱 기준 커밋](https://github.com/yw7148/blog.youngwon.me/commit/05086fd64126468b5d976cb1db15b9cfbbdc2ce3)에서 앱 코드와 테스트를 옮겼습니다. 원고 저장소, OCI 이미지 발행, Redis 키와 도메인은 그대로 사용합니다. 다음은 별도 승인 후 운영자가 진행할 절차입니다.

1. 기존 블로그 전용 Vercel 프로젝트의 연결 저장소와 브랜치, Root Directory, 빌드 설정, 환경 변수 이름 및 적용 범위, 정상 운영 배포 ID를 기록합니다. 원본 저장소와 배포는 복구용으로 남깁니다. 비밀값을 저장소나 로그에 복사하지 않습니다.
2. 블로그 프로젝트만 `yw7148/youngwon-frontend`의 `main`에 연결합니다. Root Directory는 `apps/blog`, 루트 외부 파일 포함은 켜고 Node.js 24와 Astro 프리셋을 사용합니다. 모노레포 루트에서 npm이 공유 잠금 파일을 사용하도록 하고, 앱 디렉터리에서 [`vercel.json`](vercel.json)의 빌드 명령을 실행합니다. 출력 디렉터리를 정적 `dist`로 지정하지 않습니다. 기존 도메인과 DNS, Portfolio·DevHub 프로젝트는 변경하지 않습니다.
3. 운영 승격 전에 프리뷰에서 홈, 필터 URL, 글 상세와 태그, RSS, 사이트맵, canonical, OG, 정적 자산과 이전 자산 경로를 확인합니다. 서버 변수와 공개 변수의 범위를 분리하고 프리뷰의 댓글·지표 쓰기는 격리한 테스트 저장소로 확인합니다. 운영 전환 후에는 도메인과 캐시 헤더, 기존 댓글과 집계값을 읽기 요청으로 확인합니다.
4. 응답 오류나 자산·데이터 누락이 생기면 같은 프로젝트의 직전 정상 배포로 롤백하고 Git 연결과 Root Directory, 빌드 설정을 함께 복원합니다. 기존 URL, 정적 파일, 댓글과 집계값을 다시 확인합니다. 원고나 Redis 데이터는 되돌리지 않습니다.

## 라이선스

사이트 코드는 [MIT 라이선스](LICENSE)를 따릅니다.
