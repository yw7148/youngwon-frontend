# Youngwon Frontend

영원의 포트폴리오, 블로그와 DevHub 작업실을 함께 개발하는 TypeScript 모노레포입니다.

- [포트폴리오](https://youngwon.me) · Youngwon과 운영 중인 서비스, 작업실 실험을 소개합니다. 경력과 대표 기술 글은 [소개](https://youngwon.me/ko/about)에 있습니다. [앱 소스](apps/portfolio)
- [블로그](https://blog.youngwon.me) · 키워드로 백엔드 기술 글을 찾고 읽을 수 있습니다. [앱 소스](apps/blog) · [공개 원고](https://github.com/yw7148/blog.youngwon.me-content)
- [DevHub](https://devhub.youngwon.me) · 공개 작업 메모를 펼쳐 변경의 이유와 결과를 읽고, 실험 중인 도구를 둘러볼 수 있습니다. [앱 소스](apps/devhub)

## 디자인

[홈 디자인과 라우트별 적용 범위](DESIGN.md)

## 로컬 실행

Node.js **24**를 사용합니다. 모든 명령은 저장소 루트에서 실행하며, npm Workspaces가 루트 `package-lock.json`을 공유합니다.

```sh
npm ci
npm run dev         # 포트폴리오 · http://localhost:3000
npm run dev:blog    # 블로그 · http://127.0.0.1:4321
npm run dev:devhub  # DevHub · http://localhost:5173
```

여러 앱을 함께 띄우려면 개발 서버 명령을 각각 다른 터미널에서 실행합니다. 포트폴리오 공개 홈은 환경 변수 없이 열립니다. DevHub의 기본 공개 메모는 바로 볼 수 있고, 추가로 게시된 메모를 불러오려면 로컬에서 `/api` 요청을 받는 Gateway가 필요합니다. Vite는 기본으로 `127.0.0.1:8081`에 요청을 전달합니다.

## 확인 및 배포

```sh
npm run lint
npm run check --workspace=blog-frontend
npm test --workspace=blog-frontend
npm run build
npm run test --workspace=devhub-frontend
```

`npm run build`는 세 앱을 빌드합니다. 빌드한 포트폴리오는 `npm start`로 실행합니다. DevHub의 브라우저·PWA 테스트는 [브라우저 테스트 가이드](apps/devhub/README.md#synthetic-browser-verification)를 참고하세요.

- **포트폴리오 (Next.js)** · [콘텐츠 편집과 인증 설정](apps/portfolio/README.md), [Vercel 배포와 `NOT_FOUND` 해결](apps/portfolio/README.md#deployment-notes), [Portfolio API 예제](examples/portfolio-sdk/README.md)
- **블로그 (Astro)** · [로컬 확인과 글 발행](apps/blog/README.md), [Vercel 전환과 복구](apps/blog/README.md#배포-전환과-복구)
- **DevHub (Vite + React)** · [로컬 Gateway와 OIDC 설정](apps/devhub/README.md#local-development), [Vercel 배포 요건](apps/devhub/README.md#separate-vercel-project)

<details>
<summary>인증과 정적 파일 운영</summary>

포트폴리오 서버는 [공용 OIDC·세션 패키지](packages/auth-client/README.md)를 사용합니다. DevHub는 별도 OIDC 공개 클라이언트를 쓰며, 관리자 작업실은 Gateway의 소유자 권한 확인을 거칩니다. 인증 비밀은 서버에서 관리하고 `VITE_*` 환경 변수에는 공개 설정만 넣습니다.

앱마다 별도 Vercel 프로젝트를 사용합니다. 각 앱 디렉터리를 Root Directory로 지정하고 저장소 루트의 파일을 참조할 수 있도록 설정합니다. 포트폴리오 콘텐츠 이미지는 [CDN 목록](apps/portfolio/content-images.json)을 따릅니다. 이전 배포의 CDN 파일은 보존되며, 이전 정적 경로는 현재 파일이 없을 때만 대체 경로로 연결됩니다. DevHub 관리자 모듈은 인증된 API 함수가 제공하며, 관리자·작업실·인증 콜백 문서는 `private, no-store`로 응답합니다.

</details>

## 라이선스

[MIT](LICENSE) · [포트폴리오 서드파티 고지](apps/portfolio/THIRD_PARTY_NOTICES.md)
